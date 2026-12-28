import {
  generateKeyPairSigner,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  getUtf8Encoder,
  getBase58Decoder,
  partiallySignTransaction,
  signBytes,
} from "@solana/kit";
import { getTokenProgram, createChainClient } from "@draw/core";
import { env } from "./env";
import { setTokenBalance } from "./surfnet";

/**
 * The whole card flow through the real HTTP routes, the way the browser will
 * call them: sign in, issue a card, load it, sign, submit, poll. Needs the
 * web app running (pnpm --filter @draw-card/web dev) on the fork with a Vibed
 * test key and FORK_STAND_IN_PAYEE set.
 *
 *   pnpm --filter @draw-card/scripts e2e:http [amount-usd] [base-url]
 */

const SHARES = 50_000_000_000n;

async function main(): Promise<void> {
  const amountMinor = Math.round(Number(process.argv[2] ?? "15") * 100);
  const base = process.argv[3] ?? "http://localhost:3000";

  const user = await generateKeyPairSigner();
  const { rpc } = createChainClient({ rpcUrl: env.rpcUrl });
  const program = await getTokenProgram(rpc, env.collateralMint);
  await setTokenBalance(env.rpcUrl, { owner: user.address, mint: env.collateralMint, amount: SHARES, tokenProgram: program });
  console.log(`holder   ${user.address}`);

  // Sign in once, the way a wallet's signMessage does it.
  const issuedAt = Math.floor(Date.now() / 1000);
  const message = `Sign in to Draw Card\nWallet: ${user.address}\nIssued: ${issuedAt}`;
  const signature = getBase58Decoder().decode(await signBytes(user.keyPair.privateKey, new Uint8Array(getUtf8Encoder().encode(message))));
  const auth = Buffer.from(JSON.stringify({ owner: user.address, issuedAt, signature })).toString("base64");
  const headers = { "content-type": "application/json", "x-draw-card-auth": auth };

  async function call(method: string, path: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`${method} ${path} ${res.status}: ${JSON.stringify(json)}`);
    return json;
  }

  // Unsigned requests are refused.
  const anon = await fetch(`${base}/api/card`);
  console.log(`no auth  GET /api/card -> ${anon.status}`);
  if (anon.status !== 401) throw new Error("card list answered without a signature");

  const issued = (await call("POST", "/api/card", { phone: "+14155550123" })) as { card: { id: string } };
  const cardId = issued.card.id;
  console.log(`issued   ${cardId}`);
  const again = (await call("POST", "/api/card", { phone: "+14155550123" })) as { existing: boolean };
  console.log(`again    existing=${again.existing} (no second $20.10 card)`);

  // In the sandbox, a new card switches on when we say so.
  const sandbox = await fetch(`${process.env.VIBED_API_BASE}/sandbox/cards/${cardId}/activate`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.VIBED_API_KEY}`, "idempotency-key": `act-${cardId}` },
  });
  console.log(`activate ${sandbox.status}`);

  const load = (await call("POST", `/api/card/${cardId}/load`, { sessionId: `http-${Date.now()}`, amountMinor })) as {
    transaction: string; buildToken: string; sizeBytes: number;
    load: { paymentId: string; onCardUsd: string; vibedFeeUsd: string; borrowUsd: string; standIn: boolean };
  };
  console.log(`load     $${load.load.onCardUsd} on card + $${load.load.vibedFeeUsd} Vibed fee = borrow $${load.load.borrowUsd}, ${load.sizeBytes} bytes, standIn=${load.load.standIn}`);

  const decoded = getTransactionDecoder().decode(new Uint8Array(getBase64Encoder().encode(load.transaction)));
  const signed = getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], decoded));
  const submitted = (await call("POST", "/api/tx/submit", { transaction: signed, buildToken: load.buildToken })) as {
    signature: string; status: string; card: { cardId: string; paymentId: string } | null;
  };
  console.log(`submit   ${submitted.status} ${submitted.signature}`);

  // The same load sent again must not borrow or pay a second time.
  const twice = await fetch(`${base}/api/tx/submit`, { method: "POST", headers, body: JSON.stringify({ transaction: signed, buildToken: load.buildToken }) });
  console.log(`again    same load submitted twice -> ${twice.status}`);
  if (twice.status !== 409) throw new Error("a card load could be paid twice");

  const status = (await call("GET", `/api/card/payment/${load.load.paymentId}`)) as { status: string };
  console.log(`payment  ${status.status}`);
  const cards = (await call("GET", "/api/card")) as { cards: { id: string; balanceUsd: number | null }[] };
  console.log(`balance  $${cards.cards[0]?.balanceUsd}`);

  // A sandbox purchase, then the card's own views.
  await fetch(`${process.env.VIBED_API_BASE}/sandbox/cards/${cardId}/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.VIBED_API_KEY}`, "content-type": "application/json", "idempotency-key": `buy-${cardId}` },
    body: JSON.stringify({ amount_usd: 4.5, merchant: "COFFEE SHOP" }),
  });
  const txs = (await call("GET", `/api/card/${cardId}/transactions`)) as { transactions: { amount_usd: number; description: string }[] };
  console.log(`spent    ${txs.transactions.length} transaction(s): ${txs.transactions.map((t) => `${t.description} $${t.amount_usd}`).join(", ")}`);
  // Sandbox numbers are dummies, but print only whether they came back.
  const details = (await call("POST", `/api/card/${cardId}/reveal`)) as { number: string | null; detailsUrl: string | null };
  console.log(`reveal   ${details.number ? `number ending ${details.number.slice(-4)}` : details.detailsUrl ? "secure page link" : "nothing"}`);
  const codes = (await call("GET", `/api/card/${cardId}/codes`)) as { codes: unknown[] };
  console.log(`codes    ${codes.codes.length}`);
  const frozen = (await call("POST", `/api/card/${cardId}/freeze`, { frozen: true })) as { status: string };
  const refused = await fetch(`${base}/api/card/${cardId}/load`, { method: "POST", headers, body: JSON.stringify({ sessionId: `frozen-${Date.now()}`, amountMinor: 1000 }) });
  const thawed = (await call("POST", `/api/card/${cardId}/freeze`, { frozen: false })) as { status: string };
  console.log(`freeze   ${frozen.status}, load while frozen -> ${refused.status}, unfreeze ${thawed.status}`);
  if (refused.status !== 409) throw new Error("a frozen card accepted a load");

  // Someone else can't see the card.
  const other = await generateKeyPairSigner();
  const otherAt = Math.floor(Date.now() / 1000);
  const otherMsg = `Sign in to Draw Card\nWallet: ${other.address}\nIssued: ${otherAt}`;
  const otherSig = getBase58Decoder().decode(await signBytes(other.keyPair.privateKey, new Uint8Array(getUtf8Encoder().encode(otherMsg))));
  const stranger = await fetch(`${base}/api/card/${cardId}/load`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-draw-card-auth": Buffer.from(JSON.stringify({ owner: other.address, issuedAt: otherAt, signature: otherSig })).toString("base64") },
    body: JSON.stringify({ sessionId: `stranger-${Date.now()}`, amountMinor: 1000 }),
  });
  console.log(`stranger POST load on that card -> ${stranger.status}`);
  if (stranger.status !== 404 && stranger.status !== 403) throw new Error("a stranger could load someone else's card");

  if (submitted.status !== "confirmed" || status.status !== "completed") throw new Error("load did not complete");

  // The way out: pay it all back from USDC in the wallet, then take every share back.
  async function sendSigned(plan: { transaction: string; buildToken: string }) {
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(plan.transaction));
    const wire = getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], tx));
    return (await call("POST", "/api/tx/submit", { transaction: wire, buildToken: plan.buildToken })) as { status: string; signature: string };
  }
  const usdcProgram = await getTokenProgram(rpc, env.debtMint);
  await setTokenBalance(env.rpcUrl, { owner: user.address, mint: env.debtMint, amount: 100_000_000n, tokenProgram: usdcProgram });
  const repay = (await call("POST", "/api/repay", { owner: user.address })) as { transaction: string; buildToken: string; repaidUsd: string };
  const repaid = await sendSigned(repay);
  console.log(`repay    $${repay.repaidUsd} -> ${repaid.status} ${repaid.signature}`);
  const withdraw = (await call("POST", "/api/withdraw", { owner: user.address })) as { transaction: string; buildToken: string };
  const withdrew = await sendSigned(withdraw);
  console.log(`withdraw every share -> ${withdrew.status} ${withdrew.signature}`);
  const after = (await call("GET", `/api/positions?owner=${user.address}`)) as { debtUsd: string; depositedUsd: string };
  console.log(`after    owes $${after.debtUsd}, held as security $${after.depositedUsd}`);
  if (repaid.status !== "confirmed" || withdrew.status !== "confirmed") throw new Error("repay or withdraw did not confirm");
  if (Number(after.debtUsd) > 0.001 || Number(after.depositedUsd) > 0.001) throw new Error("shares or debt left behind");

  console.log("\nPASS");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});

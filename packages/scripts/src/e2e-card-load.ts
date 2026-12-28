import {
  address,
  generateKeyPairSigner,
  getBase58Encoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  createKeyPairSignerFromBytes,
  partiallySignTransaction,
  type Address,
} from "@solana/kit";
import Decimal from "decimal.js";
import { createChainClient, getTokenProgram, USDC_MINT } from "@draw/core";
import { VibedClient, type Payment } from "@draw-card/vibed";
import { buildCardLoad, checkLoadPayment, describePaymentProblem } from "@draw-card/card";
import { env } from "./env";
import { setTokenBalance } from "./surfnet";

/**
 * A full card load against the mainnet fork.
 *
 * Vibed's sandbox is real: a real test card and a real payment, so the amounts
 * and the 3% fee come from Vibed, not from us. What the sandbox can't give is
 * a real deposit address ("SANDBOX-no-real-address"), so this swaps in a fresh
 * fork address as the stand-in payee and says so. Every other check runs as in
 * production. The proof is the payee's USDC balance afterwards: it must equal
 * Vibed's pay_amount to the cent.
 *
 *   pnpm --filter @draw-card/scripts exec tsx src/e2e-card-load.ts [amount-usd]
 */

const SHARES = 50_000_000_000n; // 500 NVDAx at 8 decimals, fork money

async function usdcBalance(rpc: ReturnType<typeof createChainClient>["rpc"], owner: Address): Promise<Decimal> {
  const res = await rpc.getTokenAccountsByOwner(owner, { mint: USDC_MINT }, { encoding: "jsonParsed" }).send();
  let total = new Decimal(0);
  for (const acc of res.value) {
    const info = (acc.account.data as { parsed: { info: { tokenAmount: { uiAmountString: string } } } }).parsed.info;
    total = total.add(info.tokenAmount.uiAmountString);
  }
  return total;
}

async function main(): Promise<void> {
  const amountUsd = new Decimal(process.argv[2] ?? "25");
  const key = process.env.VIBED_API_KEY ?? "";
  if (!key.startsWith("vbd_test_")) throw new Error("This script only runs with a Vibed test key.");
  if (!env.rpcUrl.includes("127.0.0.1") && !env.rpcUrl.includes("localhost")) {
    throw new Error("This script only runs against the local fork.");
  }

  const vibed = new VibedClient({ apiKey: key, baseUrl: process.env.VIBED_API_BASE });
  const { rpc } = createChainClient({ rpcUrl: env.rpcUrl });
  const feePayer = await createKeyPairSignerFromBytes(
    new Uint8Array(getBase58Encoder().encode(process.env.FEE_PAYER_SECRET_KEY ?? "")),
  );

  // A fresh fork-only holder with 500 shares and no SOL. The fee payer covers fees.
  const user = await generateKeyPairSigner();
  const collateralProgram = await getTokenProgram(rpc, env.collateralMint);
  await setTokenBalance(env.rpcUrl, { owner: user.address, mint: env.collateralMint, amount: SHARES, tokenProgram: collateralProgram });
  console.log(`holder    ${user.address} (500 NVDAx, 0 SOL)`);

  // 1. A real sandbox card and a real load payment.
  const { card } = await vibed.issueCard({ clientRef: user.address, phone: "+14155550123" });
  await vibed.sandbox.activate(card.id);
  const sessionId = `fork-${Date.now()}`;
  const payment: Payment = await vibed.createLoadPayment({
    cardId: card.id, amountUsd: amountUsd.toNumber(), clientRef: user.address, idempotencyKey: `load-${sessionId}`,
  });
  console.log(`vibed     card ${card.id}, payment ${payment.id}: $${amountUsd} on card, pay ${payment.pay_amount} ${payment.pay_currency}`);

  // 2. The check refuses the sandbox placeholder, exactly as it would in production.
  const asGiven = checkLoadPayment(payment, { cardId: card.id, amountUsd });
  console.log(`check     as given: ${asGiven.ok ? "ok" : `refused (${asGiven.problem}): ${describePaymentProblem(asGiven.problem)}`}`);

  // 3. Same payment, stand-in address. Everything else is Vibed's.
  const standIn = (await generateKeyPairSigner()).address;
  const check = checkLoadPayment({ ...payment, pay_address: standIn }, { cardId: card.id, amountUsd });
  if (!check.ok) throw new Error(`stand-in payment refused: ${check.problem}`);
  console.log(`check     with stand-in payee ${standIn}: ok, borrow $${check.payAmountUsd.toFixed(2)}`);

  // 4. Build, sign as the holder, co-sign as Draw, simulate, send.
  const { quote, transaction } = await buildCardLoad({
    rpc, owner: user.address, payTo: check.payTo, payAmountUsd: check.payAmountUsd,
    collateralMint: env.collateralMint, feePayer: feePayer.address, sessionId, lookupTableAddresses: env.lookupTables,
  });
  console.log(`quote     lock ${quote.collateral.amountRequired} ${quote.collateral.symbol}, borrow $${quote.borrow.amount}`);
  console.log(`tx        ${transaction.labels.length} instructions, ${transaction.sizeBytes}/1232 bytes`);

  const decoded = getTransactionDecoder().decode(new Uint8Array(getBase64Encoder().encode(transaction.wireTransaction)));
  const signed = await partiallySignTransaction([user.keyPair, feePayer.keyPair], decoded);
  const wire = getBase64EncodedWireTransaction(signed);
  const sim = await rpc.simulateTransaction(wire, { encoding: "base64", replaceRecentBlockhash: false, sigVerify: false }).send();
  if (sim.value.err) {
    console.error(JSON.stringify(sim.value.err, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
    for (const log of sim.value.logs ?? []) console.error(`  ${log}`);
    process.exit(1);
  }
  const signature = await rpc.sendTransaction(wire, { encoding: "base64", skipPreflight: true }).send();
  console.log(`landed    ${signature} (${sim.value.unitsConsumed ?? "?"} CU)`);

  // 5. The proof: the payee holds exactly what Vibed asked for.
  let received = new Decimal(0);
  for (let i = 0; i < 20 && received.isZero(); i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    received = await usdcBalance(rpc, standIn);
  }
  const expected = new Decimal(payment.pay_amount);
  console.log(`payee     received ${received.toFixed(6)} USDC, Vibed asked ${expected.toFixed(6)}`);
  if (!received.eq(expected)) throw new Error("payee balance does not match Vibed's pay_amount");

  // 6. Let the sandbox finish the load so the card shows the balance.
  await vibed.sandbox.pay(payment.id);
  const after = await vibed.getCard(card.id);
  console.log(`card      ${after.id} balance $${after.balance_usd}`);
  console.log("\nPASS: one transaction locked shares, borrowed Vibed's exact price and paid it.");
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
  process.exit(1);
});

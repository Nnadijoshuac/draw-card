import { VibedClient, VibedError } from "@draw-card/vibed";
import { loadEnv } from "./env";

// Walks one customer through the whole card life in Vibed's sandbox: issue,
// load through a /payments link (the way Draw will pay it from a loan), switch
// on, buy something. Every id is printed so the run can be quoted as evidence.

loadEnv();
const key = process.env.VIBED_API_KEY;
if (!key?.startsWith("vbd_test_")) throw new Error("Set a vbd_test_ key in .env.local; this script never runs live.");
const vibed = new VibedClient({ apiKey: key, baseUrl: process.env.VIBED_API_BASE });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (step: string, detail: unknown) => console.log(`\n▸ ${step}\n`, detail);

async function waitFor<T>(what: string, poll: () => Promise<T>, done: (v: T) => boolean, tries = 30, gapMs = 3000) {
  for (let i = 0; i < tries; i++) {
    const v = await poll();
    if (done(v)) return v;
    await sleep(gapMs);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const clientRef = `e2e-${Date.now()}`;
const before = await vibed.balance();
log("API balance before", before);

const { card, charged_usd } = await vibed.issueCard({ clientRef, phone: "+14155550123", name: "Draw Card e2e" });
log("Issued card", { id: card.id, status: card.status, first_topup_min_usd: card.first_topup_min_usd, charged_usd });

const payment = await vibed.createLoadPayment({ cardId: card.id, amountUsd: 25, clientRef });
log("Load payment (what Draw's transaction will pay)", {
  id: payment.id, status: payment.status, amount_usd: payment.amount_usd,
  pay_amount: payment.pay_amount, pay_currency: payment.pay_currency, pay_network: payment.pay_network,
  pay_address: payment.pay_address, solana_pay_url: payment.solana_pay_url,
});

await vibed.sandbox.pay(payment.id);
const settled = await waitFor("payment to complete", () => vibed.getPayment(payment.id),
  (p) => ["completed", "failed", "expired", "underpaid"].includes(p.status));
log("Payment after the simulated USDC transfer", { id: settled.id, status: settled.status, card_id: settled.card_id, error: settled.error });

try { await vibed.sandbox.activate(card.id); } catch (e) { if (!(e instanceof VibedError)) throw e; }
const live = await waitFor("card to switch on", () => vibed.getCard(card.id), (c) => !c.activation_pending);
log("Card switched on", { id: live.id, status: live.status, last4: live.last4, balance_usd: live.balance_usd });

await vibed.sandbox.purchase(card.id, 12.5, "GROCERY STORE");
const txs = await waitFor("purchase to show", () => vibed.transactions(card.id), (t) => t.data.length > 0, 10);
log("Card transactions", txs.data);

const after = await vibed.getCard(card.id);
log("Card balance after purchase", { balance_usd: after.balance_usd });
console.log("\n✓ sandbox run complete for", clientRef);

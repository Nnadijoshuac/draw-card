import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { address } from "@solana/kit";
import type { Payment, VibedClient } from "@draw-card/vibed";
import { LoadNotPayableError, openCardLoad } from "./load";

const standIn = address("HyFNN8oxpqZcMDck5t8b9LFRwHQ3PoFPnZvEgwoTJPEv");
const owner = address("C8TK1mpLWy1yQBjFz4kBXrbmdwbBPCguHksGn7XExY17");
const real = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

function vibedReturning(p: Partial<Payment>): VibedClient {
  const payment: Payment = {
    id: "pay_1", status: "waiting", purpose: "topup", card_id: "pp_1",
    amount_usd: 25, pay_amount: 25.75, pay_currency: "USDC", pay_network: "solana",
    pay_address: real, expires_at: "2099-01-01T00:00:00Z", ...p,
  };
  return { createLoadPayment: async () => payment } as unknown as VibedClient;
}

const open = (p: Partial<Payment>, sandboxPayee?: typeof standIn) =>
  openCardLoad({ vibed: vibedReturning(p), owner, cardId: "pp_1", amountUsd: new Decimal(25), sessionId: "s1", sandboxPayee });

describe("openCardLoad stand-in payee", () => {
  it("pays the stand-in for a sandbox payment", async () => {
    const r = await open({ livemode: false, pay_address: "SANDBOX-no-real-address" }, standIn);
    expect(r.payTo).toBe(standIn);
    expect(r.standIn).toBe(true);
  });
  it("ignores the stand-in for a live payment and pays Vibed's address", async () => {
    const r = await open({ livemode: true }, standIn);
    expect(r.payTo).toBe(real);
    expect(r.standIn).toBe(false);
  });
  it("ignores the stand-in when Vibed doesn't say the payment is a test", async () => {
    const r = await open({}, standIn);
    expect(r.payTo).toBe(real);
  });
  it("still refuses the sandbox placeholder without a stand-in", async () => {
    await expect(open({ livemode: false, pay_address: "SANDBOX-no-real-address" })).rejects.toBeInstanceOf(LoadNotPayableError);
  });
  it("still checks the amount when the stand-in is used", async () => {
    await expect(open({ livemode: false, amount_usd: 50 }, standIn)).rejects.toBeInstanceOf(LoadNotPayableError);
  });
});

import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Payment } from "@draw-card/vibed";
import { checkLoadPayment } from "./check";

const base: Payment = {
  id: "pay_1", status: "waiting", purpose: "topup", card_id: "pp_1",
  amount_usd: 25, pay_amount: 25.75, pay_currency: "USDC", pay_network: "solana",
  pay_address: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
  expires_at: "2026-12-29T12:00:00Z",
};
const expected = { cardId: "pp_1", amountUsd: new Decimal(25) };
const now = new Date("2026-12-28T12:00:00Z");
const problem = (p: Partial<Payment>) => {
  const r = checkLoadPayment({ ...base, ...p }, expected, now);
  return r.ok ? "ok" : r.problem;
};

describe("checkLoadPayment", () => {
  it("passes a waiting USDC payment on Solana for this card and amount", () => {
    const r = checkLoadPayment(base, expected, now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payAmountUsd.toFixed(2)).toBe("25.75");
  });
  it("refuses the sandbox placeholder address", () => {
    expect(problem({ pay_address: "SANDBOX-no-real-address" })).toBe("no_address");
  });
  it("refuses a payment for another card", () => {
    expect(problem({ card_id: "pp_2" })).toBe("wrong_card");
  });
  it("refuses a different load amount", () => {
    expect(problem({ amount_usd: 50 })).toBe("wrong_amount");
  });
  it("refuses a payment already paid", () => {
    expect(problem({ status: "paid" })).toBe("not_waiting");
  });
  it("refuses an expired link", () => {
    expect(problem({ expires_at: "2026-12-28T11:59:59Z" })).toBe("expired");
  });
  it("refuses a pay amount below the load", () => {
    expect(problem({ pay_amount: 24.99 })).toBe("bad_pay_amount");
  });
  it("refuses fractions of a cent", () => {
    expect(problem({ pay_amount: 25.755 })).toBe("bad_pay_amount");
  });
  it("refuses other networks and currencies", () => {
    expect(problem({ pay_network: "ethereum" as "solana" })).toBe("wrong_network");
    expect(problem({ pay_currency: "USDT" as "USDC" })).toBe("wrong_currency");
  });
});

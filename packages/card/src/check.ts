import Decimal from "decimal.js";
import { parseAddress } from "@draw/core";
import type { Address } from "@solana/kit";
import type { Payment } from "@draw-card/vibed";

// Before Draw borrows a cent, the payment Vibed gave us has to be one that
// loads this card with this amount, on Solana, in USDC, and still be open.
// Anything else and the user would take on debt for money that goes nowhere.

export type PaymentProblem =
  | "wrong_network"
  | "wrong_currency"
  | "no_address"
  | "wrong_card"
  | "wrong_amount"
  | "not_waiting"
  | "expired"
  | "bad_pay_amount";

export type PaymentCheck =
  | { ok: true; payTo: Address; payAmountUsd: Decimal }
  | { ok: false; problem: PaymentProblem };

export function checkLoadPayment(
  payment: Payment,
  expected: { cardId: string; amountUsd: Decimal },
  now: Date = new Date(),
): PaymentCheck {
  if (payment.pay_network !== "solana") return { ok: false, problem: "wrong_network" };
  if (payment.pay_currency !== "USDC") return { ok: false, problem: "wrong_currency" };
  if (payment.card_id !== expected.cardId) return { ok: false, problem: "wrong_card" };
  if (!new Decimal(payment.amount_usd).eq(expected.amountUsd)) return { ok: false, problem: "wrong_amount" };
  if (payment.status !== "waiting") return { ok: false, problem: "not_waiting" };
  if (payment.expires_at && new Date(payment.expires_at).getTime() <= now.getTime()) {
    return { ok: false, problem: "expired" };
  }

  // The sandbox answers "SANDBOX-no-real-address": not a key, so it stops here.
  const payTo = parseAddress(payment.pay_address);
  if (!payTo) return { ok: false, problem: "no_address" };

  // Vibed's price sits on top of the load, so the transfer is always at least
  // the load. USDC moves in whole cents here; anything finer is a bad quote.
  const pay = new Decimal(payment.pay_amount);
  if (!pay.isFinite() || pay.lt(expected.amountUsd) || !pay.mul(100).isInteger()) {
    return { ok: false, problem: "bad_pay_amount" };
  }
  return { ok: true, payTo, payAmountUsd: pay };
}

export function describePaymentProblem(problem: PaymentProblem): string {
  switch (problem) {
    case "wrong_network": return "Vibed asked for a payment off Solana.";
    case "wrong_currency": return "Vibed asked for something other than USDC.";
    case "no_address": return "This load has no real Solana address to pay (sandbox).";
    case "wrong_card": return "This payment would load a different card.";
    case "wrong_amount": return "This payment is for a different amount.";
    case "not_waiting": return "This payment is already paid or closed.";
    case "expired": return "This payment link has expired. Start the load again.";
    case "bad_pay_amount": return "Vibed's amount to pay doesn't add up.";
  }
}

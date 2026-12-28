import Decimal from "decimal.js";
import { buildDrawTransaction, buildQuote, USDC_MINT, type BuiltTransaction, type SolanaRpc } from "@draw/core";
import type { Quote } from "@draw/shared";
import type { Address } from "@solana/kit";
import type { Payment, VibedClient } from "@draw-card/vibed";
import { checkLoadPayment, describePaymentProblem } from "./check";

export class LoadNotPayableError extends Error {
  constructor(readonly problem: string, readonly payment: Payment) {
    super(problem);
    this.name = "LoadNotPayableError";
  }
}

export interface PlannedCardLoad {
  payment: Payment;
  quote: Quote;
  transaction: BuiltTransaction;
}

/**
 * Ask Vibed for a one-time payment that loads this card, and refuse it unless
 * it is exactly what we asked for. Nothing is borrowed yet.
 */
export async function openCardLoad(p: {
  vibed: VibedClient;
  owner: Address;
  cardId: string;
  amountUsd: Decimal;
  sessionId: string;
  /**
   * Test mode on a local fork only. Vibed's sandbox has no real deposit
   * address, so this address is paid instead. Ignored for any live payment.
   */
  sandboxPayee?: Address;
}): Promise<{ payment: Payment; payTo: Address; payAmountUsd: Decimal; standIn: boolean }> {
  const payment = await p.vibed.createLoadPayment({
    cardId: p.cardId,
    amountUsd: p.amountUsd.toNumber(),
    clientRef: p.owner,
    idempotencyKey: `load-${p.sessionId}`,
  });
  const standIn = Boolean(p.sandboxPayee) && payment.livemode === false;
  const checked = standIn ? { ...payment, pay_address: p.sandboxPayee! } : payment;
  const check = checkLoadPayment(checked, { cardId: p.cardId, amountUsd: p.amountUsd });
  if (!check.ok) throw new LoadNotPayableError(describePaymentProblem(check.problem), payment);
  return { payment, payTo: check.payTo, payAmountUsd: check.payAmountUsd, standIn };
}

export interface BuildCardLoadParams {
  rpc: SolanaRpc;
  owner: Address;
  payTo: Address;
  payAmountUsd: Decimal;
  collateralMint: Address;
  feePayer: Address;
  sessionId: string;
  lookupTableAddresses?: Address[];
}

/**
 * One card load is one Solana transaction: lock the stocks, borrow exactly
 * what Vibed asks for, and send it to Vibed's one-time address. If any part
 * fails, none of it happens, so nobody is left with debt and an empty card.
 */
export async function buildCardLoad(p: BuildCardLoadParams): Promise<{ quote: Quote; transaction: BuiltTransaction }> {
  // The borrow covers Vibed's full price, fee included, so the quote shows
  // the real cost of the load.
  const { quote, collateralBaseUnits, borrowBaseUnits } = await buildQuote({
    rpc: p.rpc,
    sessionId: p.sessionId,
    owner: p.owner,
    collateralMint: p.collateralMint,
    debtMint: USDC_MINT,
    amountUsd: p.payAmountUsd,
  });
  const transaction = await buildDrawTransaction({
    rpc: p.rpc,
    user: p.owner,
    destination: p.payTo,
    collateralMint: p.collateralMint,
    collateralAmount: collateralBaseUnits,
    debtMint: USDC_MINT,
    borrowAmount: borrowBaseUnits,
    feePayer: p.feePayer,
    lookupTableAddresses: p.lookupTableAddresses,
    // A first-time holder's Kamino setup rides along in the same transaction,
    // as in Draw. It fits once the lookup table is applied. Without this, the
    // first load of every new user fails with UserSetupRequiredError.
    skipSetupCheck: true,
  });
  return { quote, transaction };
}

export async function planCardLoad(
  p: Omit<BuildCardLoadParams, "payTo" | "payAmountUsd"> & { vibed: VibedClient; cardId: string; amountUsd: Decimal },
): Promise<PlannedCardLoad> {
  const opened = await openCardLoad(p);
  const built = await buildCardLoad({ ...p, payTo: opened.payTo, payAmountUsd: opened.payAmountUsd });
  return { payment: opened.payment, ...built };
}

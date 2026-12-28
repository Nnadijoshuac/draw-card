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

export interface PlanCardLoadParams {
  rpc: SolanaRpc;
  vibed: VibedClient;
  /** The user's wallet. It signs in the browser, never here. */
  owner: Address;
  cardId: string;
  /** What lands on the card, in USD. Vibed adds its price on top. */
  amountUsd: Decimal;
  collateralMint: Address;
  feePayer: Address;
  sessionId: string;
  lookupTableAddresses?: Address[];
}

export interface PlannedCardLoad {
  payment: Payment;
  quote: Quote;
  transaction: BuiltTransaction;
}

/**
 * One card load is one Solana transaction: lock the stocks, borrow exactly
 * what Vibed asks for, and send it to Vibed's one-time address. If any part
 * fails, none of it happens, so nobody is left with debt and an empty card.
 */
export async function planCardLoad(p: PlanCardLoadParams): Promise<PlannedCardLoad> {
  const payment = await p.vibed.createLoadPayment({
    cardId: p.cardId,
    amountUsd: p.amountUsd.toNumber(),
    clientRef: p.owner,
    idempotencyKey: `load-${p.sessionId}`,
  });

  const check = checkLoadPayment(payment, { cardId: p.cardId, amountUsd: p.amountUsd });
  if (!check.ok) throw new LoadNotPayableError(describePaymentProblem(check.problem), payment);

  // The borrow covers Vibed's full price, card fee included, so the user can
  // see the real cost of the load in the quote.
  const { quote, collateralBaseUnits, borrowBaseUnits } = await buildQuote({
    rpc: p.rpc,
    sessionId: p.sessionId,
    owner: p.owner,
    collateralMint: p.collateralMint,
    debtMint: USDC_MINT,
    amountUsd: check.payAmountUsd,
  });

  const transaction = await buildDrawTransaction({
    rpc: p.rpc,
    user: p.owner,
    destination: check.payTo,
    collateralMint: p.collateralMint,
    collateralAmount: collateralBaseUnits,
    debtMint: USDC_MINT,
    borrowAmount: borrowBaseUnits,
    feePayer: p.feePayer,
    lookupTableAddresses: p.lookupTableAddresses,
  });

  return { payment, quote, transaction };
}

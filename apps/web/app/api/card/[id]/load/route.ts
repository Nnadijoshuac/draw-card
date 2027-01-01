import { NextResponse, type NextRequest } from "next/server";
import Decimal from "decimal.js";
import { z } from "zod";
import { SETUP_RENT_LAMPORTS, TOKEN_ACCOUNT_RENT_LAMPORTS, canDraw, parseAllowlist, sponsorshipRecord } from "@draw/core";
import { buildCardLoad, LoadNotPayableError, openCardLoad } from "@draw-card/card";
import { chain } from "@/lib/chain";
import { publicEnv, serverEnv } from "@/lib/env";
import { getFeePayer } from "@/lib/feePayer";
import { issueFor } from "@/lib/buildToken";
import { sandboxPayee, vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  sessionId: z.string().min(8).max(80),
  /** What lands on the card, in cents. Vibed's 3% goes on top. */
  amountMinor: z.number().int().min(900).max(80_000),
});

/**
 * POST /api/card/:id/load
 *
 * Returns one unsigned transaction that locks the user's stocks, borrows
 * exactly what Vibed asks for, and pays Vibed's one-time address, which loads
 * the card. The browser signs it and posts it to /api/tx/submit like any
 * other Draw transaction.
 *
 * The destination never comes from the client. It comes from Vibed, for this
 * card, and is checked (network, currency, card, amount, still open) before
 * anything is borrowed. Loads of $800 or more are held by Vibed for a manual
 * check, so the cap sits just under that.
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;

    if (!canDraw(owner, parseAllowlist(serverEnv.betaAllowlist), { requireAllowlist: serverEnv.requireAllowlist })) {
      return jsonError(403, "not_in_beta", "Draw Card is in a small private beta, and this wallet isn't on the list yet.");
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) return jsonError(400, "invalid_request", "Loads start at $9 and go up to $800.");
    const { sessionId, amountMinor } = parsed.data;

    const { id } = await ctx.params;
    const card = await ownedCard(id, owner);
    if (!card) return jsonError(404, "no_card", "We couldn't find that card.");
    if (card.status === "frozen" || card.frozen) return jsonError(409, "frozen", "Unfreeze your card before loading it.");
    if (card.status === "failed" || card.status === "closed") return jsonError(409, "card_closed", "This card is closed.");

    const amountUsd = new Decimal(amountMinor).div(100);
    const firstLoadMin = card.first_topup_min_usd ?? 10;
    if (card.activation_pending !== false && card.last4 == null && amountUsd.lt(firstLoadMin)) {
      return jsonError(400, "first_load_min", `A new card's first load is at least $${firstLoadMin}.`);
    }

    const opened = await openCardLoad({
      vibed: vibed(), owner, cardId: card.id, amountUsd, sessionId, sandboxPayee: sandboxPayee(),
    });

    const feePayer = await getFeePayer();
    const { quote, transaction } = await buildCardLoad({
      rpc: chain().rpc,
      owner,
      payTo: opened.payTo,
      payAmountUsd: opened.payAmountUsd,
      collateralMint: publicEnv.collateralMint,
      feePayer: feePayer.address,
      sessionId,
      lookupTableAddresses: serverEnv.lookupTables,
    });

    const sponsored =
      (transaction.labels.includes("sponsorRent") ? SETUP_RENT_LAMPORTS : 0n) +
      (transaction.labels.includes("createDestinationTokenAccount") ? TOKEN_ACCOUNT_RENT_LAMPORTS : 0n);
    if (sponsored > 0n) console.info(sponsorshipRecord({ wallet: owner, lamports: sponsored, stage: "built", sessionId }));

    const buildToken = issueFor(transaction.wireTransaction, {
      kind: "card_load",
      user: owner,
      sessionId,
      cardId: card.id,
      paymentId: opened.payment.id,
      amountMinor,
      lastValidBlockHeight: transaction.lastValidBlockHeight.toString(),
      ...(sponsored > 0n ? { sponsoredLamports: sponsored.toString() } : {}),
    });

    return NextResponse.json({
      transaction: transaction.wireTransaction,
      buildToken,
      sizeBytes: transaction.sizeBytes,
      labels: transaction.labels,
      quote,
      load: {
        paymentId: opened.payment.id,
        onCardUsd: amountUsd.toFixed(2),
        vibedFeeUsd: opened.payAmountUsd.sub(amountUsd).toFixed(2),
        borrowUsd: opened.payAmountUsd.toFixed(2),
        expiresAt: opened.payment.expires_at ?? null,
        // True only in test mode on the fork: the USDC went to a stand-in, not Vibed.
        standIn: opened.standIn,
      },
    });
  } catch (error) {
    if (error instanceof LoadNotPayableError) return jsonError(502, "load_not_payable", error.message);
    return handleApiError(error);
  }
}

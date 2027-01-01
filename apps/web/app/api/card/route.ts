import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { canDraw, parseAllowlist } from "@draw/core";
import { vibed } from "@/lib/vibed";
import { requireOwner } from "@/lib/cards";
import { serverEnv } from "@/lib/env";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GET /api/card: the signed-in wallet's cards, with live balances. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { data } = await vibed().listCards(owner);
    const cards = await Promise.all(data.map((c) => vibed().getCard(c.id)));
    return NextResponse.json({
      cards: cards.map((c) => ({
        id: c.id,
        status: c.status,
        switchingOn: Boolean(c.activation_pending),
        last4: c.last4 ?? null,
        balanceUsd: c.balance_usd ?? null,
        frozen: Boolean(c.frozen),
        walletMethod: c.wallet_method ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const issueSchema = z.object({
  /** The holder's own mobile number, international format. Vibed requires it. */
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/),
  email: z.string().email().optional(),
});

/**
 * POST /api/card: issue a virtual card for the signed-in wallet.
 *
 * One card per wallet. Each one costs $20.10 from Draw's API balance, so a
 * second request returns the first card instead of buying another (the
 * Idempotency-Key is the wallet, too).
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;

    if (!canDraw(owner, parseAllowlist(serverEnv.betaAllowlist), { requireAllowlist: serverEnv.requireAllowlist })) {
      return jsonError(403, "not_in_beta", "Draw Card is in a small private beta, and this wallet isn't on the list yet.");
    }

    const parsed = issueSchema.safeParse(await request.json());
    if (!parsed.success) {
      return jsonError(400, "invalid_request", "Enter your mobile number with its country code, like +14155550123.");
    }

    const existing = await vibed().listCards(owner);
    const live = existing.data.find((c) => c.status !== "failed" && c.status !== "closed");
    if (live) return NextResponse.json({ card: { id: live.id, status: live.status }, existing: true });

    const { card } = await vibed().issueCard({ clientRef: owner, phone: parsed.data.phone, email: parsed.data.email });
    return NextResponse.json({ card: { id: card.id, status: card.status, firstLoadMinUsd: card.first_topup_min_usd ?? 10 }, existing: false });
  } catch (error) {
    return handleApiError(error);
  }
}

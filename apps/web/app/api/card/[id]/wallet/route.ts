import { NextResponse, type NextRequest } from "next/server";
import { vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * POST /api/card/:id/wallet: a fresh, short-lived link that adds the card to
 * Apple Pay or Google Pay. Never stored or logged; the link is the card.
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { id } = await ctx.params;
    const card = await ownedCard(id, owner);
    if (!card) return jsonError(404, "no_card", "We couldn't find that card.");
    const res = await vibed().walletCode(card.id);
    return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

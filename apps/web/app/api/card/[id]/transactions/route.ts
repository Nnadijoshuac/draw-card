import { NextResponse, type NextRequest } from "next/server";
import { vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GET /api/card/:id/transactions: what the card has been spent on. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { id } = await ctx.params;
    if (!(await ownedCard(id, owner))) return jsonError(404, "no_card", "We couldn't find that card.");
    const res = await vibed().transactions(id);
    // stale: the card system was busy and this is the last list it gave.
    return NextResponse.json({ transactions: res.data, stale: Boolean(res.stale) });
  } catch (error) {
    return handleApiError(error);
  }
}

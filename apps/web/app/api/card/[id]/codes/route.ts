import { NextResponse, type NextRequest } from "next/server";
import { vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * GET /api/card/:id/codes: one-time codes from the last 30 minutes, such as
 * the 3-D Secure check some online shops ask for. Cardholder only, not cached.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { id } = await ctx.params;
    if (!(await ownedCard(id, owner))) return jsonError(404, "no_card", "We couldn't find that card.");
    const { codes } = await vibed().codes(id);
    return NextResponse.json(
      { codes: codes.map((c) => ({ code: c.code, kind: c.kind, receivedAt: c.received_at })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

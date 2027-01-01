import { NextResponse, type NextRequest } from "next/server";
import { vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * POST /api/card/:id/reveal: the full card number, CVV and expiry, for the
 * cardholder only. POST rather than GET so nothing caches it or keeps it in
 * history, and nothing here logs it. Some cards answer with a single-use
 * details_url instead; that goes straight back to be opened at once.
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { id } = await ctx.params;
    if (!(await ownedCard(id, owner))) return jsonError(404, "no_card", "We couldn't find that card.");

    const card = await vibed().getCard(id, true);
    const pick = (k: string) => (typeof card[k] === "string" ? (card[k] as string) : null);
    return NextResponse.json(
      {
        number: pick("number"),
        cvv: pick("cvv"),
        expiry: pick("expiry"),
        name: pick("name"),
        billingAddress: pick("billing_address"),
        detailsUrl: pick("details_url"),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

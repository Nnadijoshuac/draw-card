import { NextResponse, type NextRequest } from "next/server";
import { vibed } from "@/lib/vibed";
import { requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * GET /api/card/payment/:id: has Vibed seen the USDC and loaded the card?
 * The transaction confirming on Solana is half of it; this is the other half.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const { id } = await ctx.params;
    const payment = (await vibed().getPayment(id)) as Awaited<ReturnType<ReturnType<typeof vibed>["getPayment"]>> & {
      client_ref?: string;
    };
    if (payment.client_ref && payment.client_ref !== owner) {
      return jsonError(404, "no_payment", "We couldn't find that load.");
    }
    return NextResponse.json({ id: payment.id, status: payment.status, cardId: payment.card_id, error: payment.error ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

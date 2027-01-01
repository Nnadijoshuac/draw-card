import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { vibed } from "@/lib/vibed";
import { ownedCard, requireOwner } from "@/lib/cards";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ frozen: z.boolean() });

/** POST /api/card/:id/freeze { frozen }: stop or restart spending on the card. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireOwner(request);
    if (auth.response) return auth.response;
    const { owner } = auth;
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) return jsonError(400, "invalid_request", "Say whether the card should be frozen.");
    const { id } = await ctx.params;
    if (!(await ownedCard(id, owner))) return jsonError(404, "no_card", "We couldn't find that card.");
    const res = await vibed().freeze(id, parsed.data.frozen);
    return NextResponse.json({ id: res.id, status: res.status, frozen: parsed.data.frozen });
  } catch (error) {
    return handleApiError(error);
  }
}

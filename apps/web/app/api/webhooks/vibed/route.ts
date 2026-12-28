import { NextResponse, type NextRequest } from "next/server";
import { parseWebhook } from "@draw-card/vibed";
import { webhookSecret } from "@/lib/vibed";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/vibed
 *
 * Read the raw body before anything parses it: the signature covers the exact
 * bytes. There's no database yet, so events are logged and the app reads live
 * state from Vibed. Answer 2xx fast so Vibed doesn't retry.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  let event;
  try {
    event = parseWebhook(raw, request.headers.get("x-vibed-signature"), webhookSecret());
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  // Card numbers and codes never go in logs. card.otp carries a code.
  const { data, ...rest } = event;
  console.info("[draw-card:vibed]", rest.type, { id: rest.id, card: data.card_id, livemode: rest.livemode });
  return NextResponse.json({ received: true });
}

import "server-only";
import { VibedClient } from "@draw-card/vibed";

let cached: VibedClient | null = null;

/** The key can issue cards and spend the API balance. Server only. */
export function vibed(): VibedClient {
  if (cached) return cached;
  const apiKey = process.env.VIBED_API_KEY;
  if (!apiKey) throw new Error("Missing required environment variable: VIBED_API_KEY");
  cached = new VibedClient({ apiKey, baseUrl: process.env.VIBED_API_BASE });
  return cached;
}

export function webhookSecret(): string {
  const secret = process.env.VIBED_WEBHOOK_SECRET;
  if (!secret) throw new Error("Missing required environment variable: VIBED_WEBHOOK_SECRET");
  return secret;
}

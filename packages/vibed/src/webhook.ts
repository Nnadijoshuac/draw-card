import { createHmac, timingSafeEqual } from "node:crypto";
import type { WebhookEvent } from "./types";

/**
 * Vibed signs each webhook with a hex HMAC-SHA256 of the raw body. Check it
 * against the raw bytes, before parsing: re-serialised JSON won't match.
 */
export function verifyWebhook(rawBody: string, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseWebhook(rawBody: string, signature: string | null | undefined, secret: string): WebhookEvent {
  if (!verifyWebhook(rawBody, signature, secret)) throw new Error("Bad Vibed webhook signature");
  return JSON.parse(rawBody) as WebhookEvent;
}

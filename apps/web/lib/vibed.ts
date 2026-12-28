import { address, type Address } from "@solana/kit";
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

/**
 * The fork's stand-in for Vibed's deposit address. Only returned with a test
 * key on a local RPC, so it can never redirect a real load.
 */
export function sandboxPayee(): Address | undefined {
  const key = process.env.VIBED_API_KEY ?? "";
  const rpc = process.env.NEXT_PUBLIC_RPC_URL ?? "";
  const payee = process.env.FORK_STAND_IN_PAYEE;
  if (!payee || !key.startsWith("vbd_test_")) return undefined;
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(rpc)) return undefined;
  return address(payee);
}

export function isSandbox(): boolean {
  return (process.env.VIBED_API_KEY ?? "").startsWith("vbd_test_");
}

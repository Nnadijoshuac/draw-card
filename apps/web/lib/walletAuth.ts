import "server-only";
import {
  address,
  getBase58Encoder,
  getPublicKeyFromAddress,
  getUtf8Encoder,
  verifySignature,
  type Address,
  type SignatureBytes,
} from "@solana/kit";

// Every card costs real money to issue and a card shows real balances, so
// card routes only answer to the wallet itself. The browser signs a short
// message once; we check it with the wallet's public key. Nothing is stored.

export const AUTH_HEADER = "x-draw-card-auth";
const MAX_AGE_SECONDS = 60 * 60;

export function signInMessage(owner: string, issuedAt: number): string {
  return `Sign in to Draw Card\nWallet: ${owner}\nIssued: ${issuedAt}`;
}

export type AuthResult = { ok: true; owner: Address } | { ok: false; reason: string };

/** Header value: base64 of JSON { owner, issuedAt, signature (base58) }. */
export async function checkWalletAuth(header: string | null, now = Date.now()): Promise<AuthResult> {
  if (!header) return { ok: false, reason: "missing" };
  let parsed: { owner?: string; issuedAt?: number; signature?: string };
  try {
    parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const { owner, issuedAt, signature } = parsed;
  if (!owner || typeof issuedAt !== "number" || !signature) return { ok: false, reason: "malformed" };

  const age = now / 1000 - issuedAt;
  if (age > MAX_AGE_SECONDS || age < -60) return { ok: false, reason: "expired" };

  let wallet: Address;
  try {
    wallet = address(owner);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  try {
    const key = await getPublicKeyFromAddress(wallet);
    const sig = new Uint8Array(getBase58Encoder().encode(signature)) as SignatureBytes;
    if (sig.length !== 64) return { ok: false, reason: "malformed" };
    const message = getUtf8Encoder().encode(signInMessage(owner, issuedAt));
    const valid = await verifySignature(key, sig, new Uint8Array(message));
    return valid ? { ok: true, owner: wallet } : { ok: false, reason: "bad-signature" };
  } catch {
    return { ok: false, reason: "bad-signature" };
  }
}

import "server-only";
import type { NextRequest } from "next/server";
import type { Address } from "@solana/kit";
import { VibedError, type Card } from "@draw-card/vibed";
import { vibed } from "./vibed";
import { AUTH_HEADER, checkWalletAuth } from "./walletAuth";
import { jsonError } from "./api";

/** The signed-in wallet, or a ready 401. */
export async function requireOwner(request: NextRequest) {
  const auth = await checkWalletAuth(request.headers.get(AUTH_HEADER));
  if (!auth.ok) {
    return { owner: null, response: jsonError(401, "sign_in", "Sign in with your wallet to see your card.") } as const;
  }
  return { owner: auth.owner, response: null } as const;
}

/**
 * Cards are filed under the wallet that asked for them (client_ref). A card
 * that isn't yours answers exactly like one that doesn't exist.
 */
export async function ownedCard(cardId: string, owner: Address): Promise<Card | null> {
  try {
    const card = await vibed().getCard(cardId);
    return card.client_ref === owner ? card : null;
  } catch (error) {
    if (error instanceof VibedError && error.status === 404) return null;
    throw error;
  }
}

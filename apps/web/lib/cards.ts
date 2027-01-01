import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import type { Address } from "@solana/kit";
import { VibedError, type Card } from "@draw-card/vibed";
import { vibed } from "./vibed";
import { AUTH_HEADER, checkWalletAuth } from "./walletAuth";
import { jsonError, type ApiError } from "./api";

/**
 * The signed-in wallet, or a ready 401. Typed as a union so a route that
 * returns `response` after checking `owner` is known to return a response;
 * without it the production build sees a possible null and refuses to build.
 */
type OwnerCheck =
  | { owner: Address; response: null }
  | { owner: null; response: NextResponse<ApiError> };

export async function requireOwner(request: NextRequest): Promise<OwnerCheck> {
  const auth = await checkWalletAuth(request.headers.get(AUTH_HEADER));
  if (!auth.ok) {
    return { owner: null, response: jsonError(401, "sign_in", "Sign in with your wallet to see your card.") };
  }
  return { owner: auth.owner as Address, response: null };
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

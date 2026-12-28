"use client";

import type { Quote } from "@draw/shared";

// The browser's side of the card routes. Every call carries the wallet's
// sign-in header; the server checks it and answers only for that wallet.

export interface CardSummary {
  id: string;
  status: string;
  switchingOn: boolean;
  last4: string | null;
  balanceUsd: number | null;
  frozen: boolean;
  walletMethod: string | null;
}

export interface LoadPlan {
  transaction: string;
  buildToken: string;
  sizeBytes: number;
  quote: Quote;
  load: { paymentId: string; onCardUsd: string; vibedFeeUsd: string; borrowUsd: string; expiresAt: string | null; standIn: boolean };
}

export interface CardTransaction {
  id: string;
  description: string;
  amount_usd: number;
  type?: string;
  status: string;
  decline_reason: string | null;
  date: string;
}

export class CardApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
  }
}

export function cardApi(auth: () => Promise<string>) {
  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetch(path, {
      method,
      headers: { "content-type": "application/json", "x-draw-card-auth": await auth() },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (!res.ok) throw new CardApiError(json.error ?? "Something went wrong. Nothing was charged.", json.code ?? "unknown", res.status);
    return json as T;
  }

  return {
    cards: () => call<{ cards: CardSummary[] }>("GET", "/api/card"),
    issue: (phone: string) => call<{ card: { id: string; status: string } }>("POST", "/api/card", { phone }),
    planLoad: (cardId: string, amountMinor: number, sessionId: string) =>
      call<LoadPlan>("POST", `/api/card/${cardId}/load`, { amountMinor, sessionId }),
    payment: (paymentId: string) => call<{ status: string; error: string | null }>("GET", `/api/card/payment/${paymentId}`),
    transactions: (cardId: string) => call<{ transactions: CardTransaction[] }>("GET", `/api/card/${cardId}/transactions`),
    reveal: (cardId: string) =>
      call<{ number: string | null; cvv: string | null; expiry: string | null; name: string | null; billingAddress: string | null; detailsUrl: string | null }>(
        "POST", `/api/card/${cardId}/reveal`),
    codes: (cardId: string) => call<{ codes: { code: string; kind: string; receivedAt: string }[] }>("GET", `/api/card/${cardId}/codes`),
    freeze: (cardId: string, frozen: boolean) => call<{ status: string }>("POST", `/api/card/${cardId}/freeze`, { frozen }),
    walletLink: (cardId: string) => call<{ status: "link" | "manual"; wallet_link?: string }>("POST", `/api/card/${cardId}/wallet`),
  };
}

/** Submit goes through Draw's route, which needs no card sign-in: the build token is the proof. */
export async function submitSigned(transaction: string, buildToken: string, failure = "That load didn't go through. Nothing was charged.") {
  const res = await fetch("/api/tx/submit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction, buildToken }),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string; signature?: string; status?: string };
  if (!res.ok) throw new CardApiError(json.error ?? failure, json.code ?? "unknown", res.status);
  return json as { signature: string; status: "confirmed" | "timeout" };
}

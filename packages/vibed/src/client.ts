import { randomUUID } from "node:crypto";
import type { Card, Payment, Pricing, Transaction } from "./types";

// Server-only. The key can issue cards and spend the API balance, so it must
// never reach a browser.

export class VibedError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "VibedError";
  }

  /** Vibed says nothing was charged and a retry later can work. */
  get retryable(): boolean {
    return this.status === 503 || this.status === 502 || this.status === 500;
  }
}

export interface VibedClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class VibedClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: VibedClientOptions) {
    if (!opts.apiKey.startsWith("vbd_test_") && !opts.apiKey.startsWith("vbd_live_")) {
      throw new Error("VIBED_API_KEY should start with vbd_test_ or vbd_live_");
    }
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? "https://vibed.cards/api/v1").replace(/\/$/, "");
    this.fetchImpl = opts.fetch ?? fetch;
  }

  get livemode(): boolean {
    return this.apiKey.startsWith("vbd_live_");
  }

  /**
   * Every POST carries an Idempotency-Key. Pass a stable one (like the
   * customer id) when a retry must never create a second card or charge.
   */
  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}` };
    if (method === "POST") {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = idempotencyKey ?? randomUUID();
    }
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const err = (json.error ?? json) as { code?: string; message?: string };
      const retry = res.headers.get("retry-after");
      throw new VibedError(
        res.status,
        String(err.code ?? res.status),
        String(err.message ?? text ?? res.statusText),
        retry ? Number(retry) : null,
      );
    }
    return json as T;
  }

  pricing() {
    return this.request<Pricing>("GET", "/pricing");
  }

  balance() {
    return this.request<{ balance_usd: number; livemode: boolean }>("GET", "/balance");
  }

  /** A card needs the holder's own mobile number; the issuer can refuse it. */
  async issueCard(p: { clientRef: string; phone?: string; email?: string; name?: string; type?: "standard" | "online" }) {
    const res = await this.request<{ card: Card; charged_usd: number; balance_usd: number }>(
      "POST",
      "/cards",
      { client_ref: p.clientRef, phone: p.phone, email: p.email, name: p.name, type: p.type },
      `card-${p.clientRef}`,
    );
    return res;
  }

  getCard(id: string, reveal = false) {
    return this.request<Card & Record<string, unknown>>(
      "GET",
      `/cards/${encodeURIComponent(id)}${reveal ? "?reveal=true" : ""}`,
    );
  }

  listCards(clientRef?: string) {
    const q = clientRef ? `?client_ref=${encodeURIComponent(clientRef)}` : "";
    return this.request<{ data: Card[] }>("GET", `/cards${q}`);
  }

  transactions(cardId: string) {
    return this.request<{ data: Transaction[]; stale?: boolean }>(
      "GET",
      `/cards/${encodeURIComponent(cardId)}/transactions`,
    );
  }

  /** One-time codes from the last 30 minutes, such as 3-D Secure checks. */
  codes(cardId: string) {
    return this.request<{ codes: { code: string; kind: string; received_at: string }[]; wallet_code_status?: string }>(
      "GET",
      `/cards/${encodeURIComponent(cardId)}/codes`,
    );
  }

  walletCode(cardId: string) {
    return this.request<{ id: string; status: "link" | "manual"; wallet_link?: string }>(
      "POST",
      `/cards/${encodeURIComponent(cardId)}/wallet-code`,
    );
  }

  freeze(cardId: string, frozen: boolean) {
    return this.request<{ id: string; status: string }>(
      "POST",
      `/cards/${encodeURIComponent(cardId)}/${frozen ? "freeze" : "unfreeze"}`,
    );
  }

  /**
   * The seam Draw Card is built on: Vibed answers with a one-time Solana
   * address and an exact USDC amount. Whoever pays it loads the card, so the
   * borrowed USDC can go straight there in the same transaction as the loan.
   */
  createLoadPayment(p: { cardId: string; amountUsd: number; clientRef: string; idempotencyKey?: string }) {
    return this.request<Payment>(
      "POST",
      "/payments",
      { type: "topup", card_id: p.cardId, amount_usd: p.amountUsd, client_ref: p.clientRef },
      p.idempotencyKey,
    );
  }

  getPayment(id: string) {
    return this.request<Payment>("GET", `/payments/${encodeURIComponent(id)}`);
  }

  // Sandbox-only helpers. They answer 404 with a live key.
  readonly sandbox = {
    pay: (paymentId: string) =>
      this.request<unknown>("POST", `/sandbox/payments/${encodeURIComponent(paymentId)}/pay`),
    activate: (cardId: string) =>
      this.request<unknown>("POST", `/sandbox/cards/${encodeURIComponent(cardId)}/activate`),
    purchase: (cardId: string, amountUsd: number, merchant: string, outcome: "approved" | "declined" = "approved") =>
      this.request<unknown>("POST", `/sandbox/cards/${encodeURIComponent(cardId)}/transactions`, {
        amount_usd: amountUsd,
        merchant,
        outcome,
      }),
    reset: () => this.request<unknown>("POST", "/sandbox/reset"),
  };
}

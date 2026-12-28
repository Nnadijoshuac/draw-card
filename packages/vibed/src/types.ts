// Shapes of the Vibed Cards API, as documented at https://vibed.cards/llms.txt.
// Only the fields Draw Card reads are typed; the API sends more.

export type CardStatus = "active" | "processing" | "frozen" | "failed" | "closed";

export interface Card {
  id: string;
  status: CardStatus;
  type?: "standard" | "online";
  wallet_method?: "link" | "none";
  first_topup_min_usd?: number;
  activation_pending?: boolean;
  last4?: string | null;
  expiry?: string | null;
  balance_usd?: number | null;
  frozen?: boolean;
  client_ref?: string | null;
  livemode?: boolean;
}

export type PaymentStatus =
  | "waiting" | "paid" | "processing" | "completed" | "failed" | "expired" | "underpaid";

export interface Payment {
  id: string;
  status: PaymentStatus;
  purpose: "topup" | "card";
  card_id: string | null;
  amount_usd: number;
  price_usd?: number;
  fee_usd?: number;
  /** Exact USDC the customer must send. Sending less is "underpaid". */
  pay_amount: number;
  pay_currency: "USDC";
  pay_network: "solana";
  /** One-time Solana address for this payment. */
  pay_address: string;
  checkout_url?: string;
  solana_pay_url?: string;
  expires_at?: string;
  error?: string;
  livemode?: boolean;
}

export interface Transaction {
  id: string;
  description: string;
  /** Negative for spending, positive for loads and refunds. */
  amount_usd: number;
  type?: "purchase" | "topup" | "refund" | string;
  currency?: string;
  status: string;
  decline_reason: string | null;
  date: string;
}

export interface Pricing {
  card_issue_usd: number;
  topup_fee_percent: number;
  topup_fixed_fee_usd: number;
  topup_min_usd: number;
}

export type WebhookEventType =
  | "card.issued" | "card.failed" | "card.transaction" | "card.otp"
  | "topup.completed" | "topup.failed" | "balance.low"
  | "payment.completed" | "payment.failed" | "payment.expired" | "payment.underpaid"
  | "test.ping";

export interface WebhookEvent {
  id: string;
  type: WebhookEventType;
  created_at: string;
  livemode?: boolean;
  data: Record<string, unknown> & { card_id?: string; client_ref?: string };
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUsd, type Portfolio, type Quote } from "@draw/shared";
import { useDrawWallet } from "@/lib/useDrawWallet";
import { PinSheet } from "@/components/PinSheet";
import { cardApi, submitSigned, CardApiError, type CardSummary, type CardTransaction } from "@/lib/cardClient";

// One screen: sign in, get a card, load it from your shares, spend.
// The load is the product. Everything it costs is on screen before the PIN.

const VIBED_FEE = 0.03;
const MIN_LOAD = 9;
const MAX_LOAD = 799;

type LoadPhase = "idle" | "pin" | "loading" | "waiting" | "done" | "failed";

export default function CardPage() {
  const wallet = useDrawWallet();

  if (!wallet.ready) return <Shell><p className="text-[var(--color-muted)]">Loading</p></Shell>;
  if (!wallet.authenticated) return <SignedOut onSignIn={wallet.login} />;
  if (!wallet.address) {
    return <Shell><p className="text-[var(--color-muted)]">{wallet.walletError ?? "Setting up your account"}</p></Shell>;
  }
  return <SignedIn />;
}

function SignedOut({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Shell>
      <h1 className="text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.05] tracking-tight">
        Spend your shares.
        <span className="block font-normal italic text-[var(--color-muted)]">Keep every one of them.</span>
      </h1>
      <p className="mt-6 max-w-md text-[16px] text-[var(--color-muted)]">
        Draw Card is a Visa card you load by borrowing against the stocks you hold. Your shares stay yours.
        Pay back when you like.
      </p>
      <button onClick={onSignIn} className="mt-8 rounded-full bg-[var(--color-accent)] px-6 py-3 text-[15px] font-medium text-white hover:bg-[var(--color-accent-ink)]">
        Sign in with email
      </button>
      <p className="mt-4 text-[13px] text-[var(--color-muted)]">No wallet, no seed phrase. An email or phone number is enough.</p>
    </Shell>
  );
}

function SignedIn() {
  const wallet = useDrawWallet();
  const api = useMemo(() => cardApi(wallet.cardAuth), [wallet.cardAuth]);
  const [card, setCard] = useState<CardSummary | null | undefined>(undefined);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { cards } = await api.cards();
      setCard(cards.find((c) => c.status !== "failed" && c.status !== "closed") ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [api]);

  const refreshPortfolio = useCallback(async () => {
    if (!wallet.address) return;
    try {
      const res = await fetch(`/api/positions?owner=${encodeURIComponent(wallet.address)}`);
      if (res.ok) setPortfolio((await res.json()) as Portfolio);
    } catch {
      /* the figures are guidance; the server re-reads everything before a load */
    }
  }, [wallet.address]);

  useEffect(() => {
    void refresh();
    void refreshPortfolio();
  }, [refresh, refreshPortfolio]);

  // A new card switches on a few minutes after its first load. Vibed has no
  // event for that, so check every 30 seconds while it's switching on.
  useEffect(() => {
    if (!card?.switchingOn) return;
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [card?.switchingOn, refresh]);

  return (
    <Shell onSignOut={() => void wallet.logout()}>
      {error && <p className="mb-6 rounded-[var(--radius-control)] bg-red-50 px-4 py-3 text-[14px] text-[var(--color-danger)]">{error}</p>}
      {card === undefined && <p className="text-[var(--color-muted)]">Loading your card</p>}
      {card === null && <GetCard api={api} onIssued={refresh} />}
      {card && (
        <>
          <CardFace card={card} />
          <Holdings portfolio={portfolio} />
          <LoadCard api={api} card={card} portfolio={portfolio} onLoaded={() => { void refresh(); void refreshPortfolio(); }} />
          <CardActions api={api} card={card} onChange={refresh} />
          <Activity api={api} card={card} />
        </>
      )}
    </Shell>
  );
}

function GetCard({ api, onIssued }: { api: ReturnType<typeof cardApi>; onIssued: () => void }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /^\+[1-9]\d{6,14}$/.test(phone.replace(/[\s()-]/g, ""));

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      await api.issue(phone.replace(/[\s()-]/g, ""));
      onIssued();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1 className="text-[clamp(1.75rem,4vw,2.75rem)] font-semibold leading-tight tracking-tight">
        Get your card.
        <span className="block font-normal italic text-[var(--color-muted)]">It works anywhere Visa does.</span>
      </h1>
      <p className="mt-4 max-w-md text-[15px] text-[var(--color-muted)]">
        A virtual Visa you can add to Apple Pay or Google Pay. It costs $20.10, once. No monthly fee.
      </p>
      <label className="mt-8 block text-[13px] text-[var(--color-accent)]">Your mobile number</label>
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        inputMode="tel"
        placeholder="+1 415 555 0123"
        className="mt-2 w-full max-w-sm rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-3 text-[16px] outline-none focus:border-[var(--color-accent)]"
      />
      <p className="mt-2 text-[13px] text-[var(--color-muted)]">With the country code. The card issuer needs it for online payment checks.</p>
      {error && <p className="mt-3 text-[14px] text-[var(--color-danger)]">{error}</p>}
      <button
        disabled={!valid || busy}
        onClick={() => void issue()}
        className="mt-6 rounded-full bg-[var(--color-accent)] px-6 py-3 text-[15px] font-medium text-white disabled:opacity-40"
      >
        {busy ? "Getting your card" : "Get my card"}
      </button>
    </section>
  );
}

function CardFace({ card }: { card: CardSummary }) {
  return (
    <section>
      <div className="relative aspect-[1.586] w-full max-w-sm overflow-hidden rounded-[18px] bg-[var(--color-accent)] p-6 text-white shadow-[var(--shadow-raise)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/draw-white.svg" alt="Draw" className="h-6 w-auto" />
        <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between">
          <div>
            <p className="text-[13px] opacity-75">{card.frozen ? "Frozen" : card.switchingOn ? "Switching on" : "Balance"}</p>
            <p className="text-[28px] font-semibold tabular-nums">{card.balanceUsd == null ? "—" : formatUsd(String(card.balanceUsd))}</p>
          </div>
          <p className="text-[15px] tabular-nums opacity-90">{card.last4 ? `•••• ${card.last4}` : ""}</p>
        </div>
      </div>
      {card.switchingOn && (
        <p className="mt-3 max-w-sm text-[13px] text-[var(--color-muted)]">
          Your card switches on a few minutes after its first load. This page checks for you.
        </p>
      )}
    </section>
  );
}

function Holdings({ portfolio }: { portfolio: Portfolio | null }) {
  if (!portfolio) return null;
  return (
    <dl className="mt-8 grid max-w-sm grid-cols-2 gap-y-2 text-[14px]">
      <dt className="text-[var(--color-muted)]">Your shares</dt>
      <dd className="text-right tabular-nums">{formatUsd(portfolio.totalValueUsd)}</dd>
      <dt className="text-[var(--color-muted)]">You owe</dt>
      <dd className="text-right tabular-nums">{formatUsd(portfolio.debtUsd)}</dd>
      <dt className="text-[var(--color-muted)]">You can load up to</dt>
      <dd className="text-right tabular-nums">{formatUsd(cardRoom(portfolio.availableToSpendUsd))}</dd>
    </dl>
  );
}

/** What can land on the card once Vibed's 3% is paid out of what Draw may lend. */
function cardRoom(availableToSpendUsd: string): string {
  const room = Math.floor((Number(availableToSpendUsd) / (1 + VIBED_FEE)) * 100) / 100;
  return String(Math.max(0, Math.min(room, MAX_LOAD)));
}

function LoadCard({
  api, card, portfolio, onLoaded,
}: { api: ReturnType<typeof cardApi>; card: CardSummary; portfolio: Portfolio | null; onLoaded: () => void }) {
  const wallet = useDrawWallet();
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<Quote | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const session = useRef(`load-${crypto.randomUUID()}`);

  const onCard = Number(amount || 0);
  const firstLoad = card.balanceUsd == null || card.switchingOn;
  const min = firstLoad ? 10 : MIN_LOAD;
  const fee = Math.ceil(onCard * VIBED_FEE * 100) / 100;
  const borrow = onCard + fee;
  const room = portfolio ? Number(cardRoom(portfolio.availableToSpendUsd)) : Infinity;
  const valid = onCard >= min && onCard <= Math.min(MAX_LOAD, room);

  // Show what the load does to the user's shares before they commit.
  useEffect(() => {
    if (!valid || !wallet.address) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      void fetch("/api/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: session.current, owner: wallet.address, amountMinor: Math.round(borrow * 100) }),
      })
        .then(async (res) => {
          const body = (await res.json()) as Quote & { error?: string };
          if (!res.ok) throw new Error(body.error ?? "We couldn't price that load.");
          setPreview(body);
          setPreviewError(null);
        })
        .catch((e: unknown) => {
          setPreview(null);
          setPreviewError(e instanceof Error ? e.message : String(e));
        });
    }, 350);
    return () => clearTimeout(t);
  }, [valid, borrow, wallet.address]);

  const loading = useRef(false);

  async function load() {
    // One load per confirmation, whatever calls this twice.
    if (loading.current) return;
    loading.current = true;
    setPhase("loading");
    setError(null);
    try {
      const plan = await api.planLoad(card.id, Math.round(onCard * 100), session.current);
      const signed = await wallet.signTransaction(plan.transaction);
      const sent = await submitSigned(signed, plan.buildToken);
      setSignature(sent.signature);
      setPhase("waiting");
      // The money has left on Solana. Now wait for Vibed to see it and load the card.
      for (let i = 0; i < 40; i += 1) {
        const p = await api.payment(plan.load.paymentId);
        if (p.status === "completed") break;
        if (p.status === "failed" || p.status === "expired" || p.status === "underpaid") {
          throw new CardApiError(p.error ?? "The card system didn't accept the payment.", p.status, 502);
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      setPhase("done");
      setAmount("");
      session.current = `load-${crypto.randomUUID()}`;
      onLoaded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("failed");
      session.current = `load-${crypto.randomUUID()}`;
    } finally {
      loading.current = false;
    }
  }

  return (
    <section className="mt-12 max-w-sm">
      <h2 className="text-[19px] font-medium">Load your card</h2>
      <p className="mt-1 text-[14px] text-[var(--color-muted)]">From your shares, in one step. Nothing is sold.</p>
      <div className="mt-5 flex items-center rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 focus-within:border-[var(--color-accent)]">
        <span className="text-[22px] text-[var(--color-muted)]">$</span>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          inputMode="decimal"
          placeholder={String(min)}
          className="w-full bg-transparent px-2 py-3 text-[22px] tabular-nums outline-none focus-visible:outline-none"
        />
      </div>
      {onCard > 0 && !valid && (
        <p className="mt-2 text-[13px] text-[var(--color-danger)]">
          {onCard < min ? `Loads start at $${min}${firstLoad ? " for a new card" : ""}.` : `You can load up to ${formatUsd(String(Math.min(MAX_LOAD, room)))} right now.`}
        </p>
      )}

      {valid && (
        <dl className="mt-5 grid grid-cols-2 gap-y-2 text-[14px]">
          <dt className="text-[var(--color-muted)]">On your card</dt>
          <dd className="text-right tabular-nums">{formatUsd(String(onCard))}</dd>
          <dt className="text-[var(--color-muted)]">Card fee (3%)</dt>
          <dd className="text-right tabular-nums">{formatUsd(String(fee))}</dd>
          <dt className="text-[var(--color-muted)]">You borrow</dt>
          <dd className="text-right font-medium tabular-nums">{formatUsd(String(borrow))}</dd>
          {preview && (
            <>
              <dt className="text-[var(--color-muted)]">Shares held as security</dt>
              <dd className="text-right tabular-nums">{Number(preview.collateral.amountRequired).toFixed(4)} {preview.collateral.symbol}</dd>
              <dt className="text-[var(--color-muted)]">Interest</dt>
              <dd className="text-right tabular-nums">{Number(preview.borrow.aprPercent).toFixed(2)}% a year</dd>
              <dt className="text-[var(--color-muted)]">Sold only if {preview.collateral.symbol.replace(/x$/, "")} falls to</dt>
              <dd className="text-right tabular-nums">{formatUsd(preview.after.liquidationPriceUsd)}</dd>
            </>
          )}
        </dl>
      )}
      {previewError && <p className="mt-3 text-[13px] text-[var(--color-danger)]">{previewError}</p>}

      <button
        disabled={!valid || !preview || phase === "loading" || phase === "waiting"}
        onClick={() => setPhase("pin")}
        className="mt-6 w-full rounded-full bg-[var(--color-accent)] px-6 py-3 text-[15px] font-medium text-white disabled:opacity-40"
      >
        {phase === "waiting" ? "Loading your card" : `Load ${valid ? formatUsd(String(onCard)) : "card"}`}
      </button>

      {phase === "done" && <p className="mt-3 text-[14px] text-[var(--color-positive)]">Loaded. Your shares are still yours.</p>}
      {phase === "failed" && error && <p className="mt-3 text-[14px] text-[var(--color-danger)]">{error}</p>}
      {signature && (
        <p className="mt-2 truncate text-[12px] text-[var(--color-muted)]">Transaction {signature}</p>
      )}

      <PinSheet
        open={phase === "pin" || phase === "loading"}
        title={`Load ${formatUsd(String(onCard))}`}
        subtitle={`You borrow ${formatUsd(String(borrow))} against your shares`}
        busy={phase === "loading"}
        error={null}
        onConfirm={() => void load()}
        onCancel={() => setPhase("idle")}
      />
    </section>
  );
}

function CardActions({ api, card, onChange }: { api: ReturnType<typeof cardApi>; card: CardSummary; onChange: () => void }) {
  const [details, setDetails] = useState<Awaited<ReturnType<ReturnType<typeof cardApi>["reveal"]>> | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = !card.switchingOn && card.last4 != null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const pill = "rounded-full border border-[var(--color-line)] px-4 py-2 text-[14px] hover:border-[var(--color-ink)] disabled:opacity-40";

  return (
    <section className="mt-12 max-w-sm">
      <div className="flex flex-wrap gap-2">
        <button className={pill} disabled={!ready || busy} onClick={() => void run(async () => {
          if (details) return setDetails(null);
          const d = await api.reveal(card.id);
          if (d.detailsUrl) window.open(d.detailsUrl, "_blank", "noopener");
          else setDetails(d);
        })}>{details ? "Hide details" : "Show card details"}</button>
        <button className={pill} disabled={!ready || busy} onClick={() => void run(async () => {
          const w = await api.walletLink(card.id);
          if (w.wallet_link) setLink(w.wallet_link);
          else setNote("This card is added by hand: open your wallet app, tap +, and type in the card details.");
        })}>Add to Apple Pay or Google Pay</button>
        <button className={pill} disabled={busy} onClick={() => void run(async () => {
          await api.freeze(card.id, !card.frozen);
          onChange();
        })}>{card.frozen ? "Unfreeze" : "Freeze"}</button>
      </div>

      {details && (
        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-4 text-[14px]">
          <dt className="text-[var(--color-muted)]">Number</dt>
          <dd className="font-mono tabular-nums">{details.number?.replace(/(\d{4})(?=\d)/g, "$1 ")}</dd>
          <dt className="text-[var(--color-muted)]">Expires</dt>
          <dd className="tabular-nums">{details.expiry}</dd>
          <dt className="text-[var(--color-muted)]">CVV</dt>
          <dd className="tabular-nums">{details.cvv}</dd>
          {details.billingAddress && (<><dt className="text-[var(--color-muted)]">Billing address</dt><dd>{details.billingAddress}</dd></>)}
        </dl>
      )}
      {link && (
        <p className="mt-4 text-[14px]">
          <a href={link} target="_blank" rel="noopener noreferrer" className="text-[var(--color-accent)] underline">Open on your phone</a>
          <span className="text-[var(--color-muted)]"> to add the card. The link works once.</span>
        </p>
      )}
      {note && <p className="mt-3 text-[14px] text-[var(--color-muted)]">{note}</p>}
    </section>
  );
}

function Activity({ api, card }: { api: ReturnType<typeof cardApi>; card: CardSummary }) {
  const [txs, setTxs] = useState<CardTransaction[]>([]);
  const [codes, setCodes] = useState<{ code: string; kind: string; receivedAt: string }[]>([]);

  useEffect(() => {
    if (card.switchingOn) return;
    void api.transactions(card.id).then((r) => setTxs(r.transactions)).catch(() => {});
    void api.codes(card.id).then((r) => setCodes(r.codes)).catch(() => {});
  }, [api, card.id, card.balanceUsd, card.switchingOn]);

  return (
    <section className="mt-12 max-w-sm">
      {codes.length > 0 && (
        <div className="mb-8 rounded-[var(--radius-card)] bg-[var(--color-accent-bg)] p-4">
          <p className="text-[13px] text-[var(--color-accent)]">A shop is asking for a code</p>
          {codes.map((c) => (
            <p key={c.receivedAt} className="mt-1 text-[22px] font-semibold tabular-nums tracking-widest">{c.code}</p>
          ))}
        </div>
      )}
      <h2 className="text-[19px] font-medium">Activity</h2>
      {txs.length === 0 && <p className="mt-2 text-[14px] text-[var(--color-muted)]">Nothing yet.</p>}
      <ul className="mt-3 divide-y divide-[var(--color-line)]">
        {txs.map((t) => (
          <li key={t.id} className="flex justify-between py-3 text-[14px]">
            <span>
              {t.type === "topup" ? "Loaded from your shares" : t.description}
              {t.decline_reason && <span className="block text-[12px] text-[var(--color-danger)]">Declined: {t.decline_reason}</span>}
            </span>
            <span className={`tabular-nums ${t.amount_usd > 0 ? "text-[var(--color-positive)]" : ""}`}>
              {t.amount_usd > 0 ? "+" : "−"}{formatUsd(String(Math.abs(t.amount_usd)))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Shell({ children, onSignOut }: { children: React.ReactNode; onSignOut?: () => void }) {
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-6 pb-24">
      <header className="flex items-center justify-between py-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/draw-black.svg" alt="Draw" className="h-5 w-auto" />
        {onSignOut && <button onClick={onSignOut} className="text-[13px] text-[var(--color-muted)] hover:text-[var(--color-ink)]">Sign out</button>}
      </header>
      <div className="pt-10">{children}</div>
    </main>
  );
}

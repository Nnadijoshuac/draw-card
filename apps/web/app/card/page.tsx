"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUsd, type Portfolio, type Quote } from "@draw/shared";
import { useDrawWallet } from "@/lib/useDrawWallet";
import { useMedia } from "@/lib/useMedia";
import { PinSheet } from "@/components/PinSheet";
import { CardArt, Glyph } from "@/components/card/CardArt";
import { Keypad } from "@/components/card/Keypad";
import { cardApi, submitSigned, CardApiError, type CardSummary, type CardTransaction } from "@/lib/cardClient";

// Draw Card. The card is the hero object; your real numbers float around it.
// Desktop gets a stage and a load column side by side. A phone gets the card
// first and a load sheet with a keypad, the way a money app should feel.

const VIBED_FEE = 0.03;
const MIN_LOAD = 9;
const MAX_LOAD = 799;

type Api = ReturnType<typeof cardApi>;
type LoadPhase = "idle" | "pin" | "loading" | "waiting" | "done" | "failed";

export default function CardPage() {
  const wallet = useDrawWallet();
  if (!wallet.ready) return <Frame><Quiet>Loading</Quiet></Frame>;
  if (!wallet.authenticated) return <SignedOut onSignIn={wallet.login} />;
  if (!wallet.address) return <Frame><Quiet>{wallet.walletError ?? "Setting up your account"}</Quiet></Frame>;
  return <SignedIn />;
}

/* ------------------------------------------------------------------ shell */

function Frame({ children, status, onSignOut }: { children: React.ReactNode; status?: string | null; onSignOut?: () => void }) {
  return (
    <div className="min-h-screen bg-[var(--color-paper)]">
      <header className="sticky top-0 z-30 bg-[var(--color-paper)]/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 lg:px-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/draw-black.svg" alt="Draw" className="h-5 w-auto" />
          {status && (
            <span className="shimmer rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--color-accent-ink)]">{status}</span>
          )}
          {onSignOut ? (
            <button onClick={onSignOut} className="rounded-full px-3 py-1.5 text-[13px] text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]">
              Sign out
            </button>
          ) : <span />}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-24 lg:px-8">{children}</main>
    </div>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="pt-16 text-[15px] text-[var(--color-muted)]">{children}</p>;
}

/** The coloured field the card floats on, with chips that carry real numbers. */
function Stage({ children, chips = [] }: { children: React.ReactNode; chips?: { label: string; value: string; at: string; tilt: string }[] }) {
  return (
    <div className="stage grain relative overflow-hidden rounded-[32px] px-6 py-14 sm:px-12 sm:py-20">
      <div className="relative z-10 mx-auto w-full max-w-[440px]">{children}</div>
      {chips.map((c, i) => (
        <div
          key={c.label}
          className={`chip drift absolute z-20 hidden rounded-2xl px-4 py-2.5 sm:block ${c.at}`}
          style={{ ["--tilt" as string]: c.tilt, animationDelay: `${i * -2}s` }}
        >
          <p className="text-[11px] text-[var(--color-muted)]">{c.label}</p>
          <p className="text-[17px] font-semibold tabular-nums text-[var(--color-ink)]">{c.value}</p>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- signed out */

function SignedOut({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Frame>
      <section className="grid items-center gap-10 pt-8 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:pt-16">
        <div>
          <h1 className="text-[clamp(2.4rem,5.4vw,4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            Spend your <Glyph /> shares.
            <span className="block font-normal italic text-[var(--color-muted)]">Keep every one of them.</span>
          </h1>
          <p className="mt-6 max-w-md text-[16px] leading-relaxed text-[var(--color-muted)]">
            A Visa card you load by borrowing against the stocks you hold. Nothing is sold. Pay it back when you like.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <button onClick={onSignIn} className="rounded-full bg-[var(--color-accent)] px-7 py-3.5 text-[15px] font-medium text-white transition-colors hover:bg-[var(--color-accent-ink)]">
              Sign in with email
            </button>
            <span className="text-[13px] text-[var(--color-muted)]">No wallet or seed phrase needed.</span>
          </div>
        </div>
        <Stage
          chips={[
            { label: "Card costs", value: "$20.10 once", at: "left-6 top-8", tilt: "-4deg" },
            { label: "Loads from", value: "$9", at: "right-8 top-14", tilt: "3deg" },
            { label: "Works with", value: "Apple Pay · Google Pay", at: "bottom-8 left-1/2 -translate-x-1/2", tilt: "-2deg" },
          ]}
        >
          <CardArt last4={null} label="On your card" amount="$0.00" />
        </Stage>
      </section>

      <section className="mt-24 grid gap-6 sm:grid-cols-3">
        {[
          ["Load", "Pick an amount. Draw borrows it against your shares and loads the card, in one step."],
          ["Spend", "Tap to pay with Apple Pay or Google Pay, or use the number online."],
          ["Keep", "Your shares stay yours the whole time. They're sold only if the price falls a long way."],
        ].map(([t, d], i) => (
          <div key={t} className="rounded-[24px] bg-[var(--color-surface)] p-7">
            <p className="text-[13px] text-[var(--color-accent)]">0{i + 1}</p>
            <h3 className="mt-6 text-[19px] font-medium">{t}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-muted)]">{d}</p>
          </div>
        ))}
      </section>
    </Frame>
  );
}

/* --------------------------------------------------------------- signed in */

function SignedIn() {
  const wallet = useDrawWallet();
  const api = useMemo(() => cardApi(wallet.cardAuth), [wallet.cardAuth]);
  const desktop = useMedia("(min-width: 1024px)");
  const [card, setCard] = useState<CardSummary | null | undefined>(undefined);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);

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

  // A new card switches on a few minutes after its first load, with no event
  // for it, so check every 30 seconds while it's switching on.
  useEffect(() => {
    if (!card?.switchingOn) return;
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [card?.switchingOn, refresh]);

  const onLoaded = useCallback(() => {
    void refresh();
    void refreshPortfolio();
  }, [refresh, refreshPortfolio]);

  if (card === undefined) {
    return <Frame onSignOut={() => void wallet.logout()}>{error ? <Notice>{error}</Notice> : <Quiet>Loading your card</Quiet>}</Frame>;
  }

  if (card === null) {
    return (
      <Frame onSignOut={() => void wallet.logout()}>
        {error && <Notice>{error}</Notice>}
        <GetCard api={api} onIssued={refresh} />
      </Frame>
    );
  }

  const chips = portfolio
    ? [
        { label: "Your shares", value: formatUsd(portfolio.totalValueUsd), at: "left-6 top-6", tilt: "-4deg" },
        { label: "You owe", value: formatUsd(portfolio.debtUsd), at: "right-6 top-10", tilt: "3deg" },
        { label: "You can load", value: formatUsd(cardRoom(portfolio.availableToSpendUsd)), at: "bottom-6 right-10", tilt: "-2deg" },
      ]
    : [];

  const load = (
    <LoadPanel api={api} card={card} portfolio={portfolio} onStatus={setStatus} onLoaded={onLoaded} onClose={desktop ? undefined : () => setSheet(false)} />
  );

  return (
    <Frame status={status} onSignOut={() => void wallet.logout()}>
      {error && <Notice>{error}</Notice>}
      <div className="grid gap-8 pt-4 lg:grid-cols-[1.35fr_1fr] lg:gap-10 lg:pt-8">
        <div className="min-w-0">
          <Stage chips={chips}>
            <CardArt
              last4={card.last4}
              frozen={card.frozen}
              label={card.frozen ? "Frozen" : card.switchingOn ? "Switching on" : "On your card"}
              amount={card.balanceUsd == null ? "$0.00" : formatUsd(String(card.balanceUsd))}
            />
            {card.switchingOn && (
              <p className="mt-5 text-center text-[13px] text-[var(--color-muted)]">Your card switches on a few minutes after its first load. This page checks for you.</p>
            )}
          </Stage>

          {/* On a phone the money figures sit under the card instead of floating. */}
          {portfolio && (
            <dl className="mt-5 grid grid-cols-3 gap-2 sm:hidden">
              {chips.map((c) => (
                <div key={c.label} className="rounded-2xl bg-[var(--color-surface)] px-3 py-3">
                  <dt className="text-[11px] text-[var(--color-muted)]">{c.label}</dt>
                  <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">{c.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <CardActions api={api} card={card} onChange={refresh} onLoad={desktop ? undefined : () => setSheet(true)} />
          {!desktop && <div className="mt-10"><Shares portfolio={portfolio} /></div>}
          <Activity api={api} card={card} />
        </div>

        {desktop && (
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            {load}
            <Shares portfolio={portfolio} />
          </aside>
        )}
      </div>

      {!desktop && sheet && (
        <div className="fixed inset-0 z-40">
          <button aria-label="Close" className="veil absolute inset-0 bg-black/30" onClick={() => setSheet(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-8 pt-3 shadow-[var(--shadow-sheet)]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--color-line)]" />
            {load}
          </div>
        </div>
      )}
    </Frame>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="mb-6 mt-4 rounded-2xl bg-red-50 px-4 py-3 text-[14px] text-[var(--color-danger)]">{children}</p>;
}

/** What can land on the card once Vibed's 3% is paid out of what Draw may lend. */
function cardRoom(availableToSpendUsd: string): string {
  const room = Math.floor((Number(availableToSpendUsd) / (1 + VIBED_FEE)) * 100) / 100;
  return String(Math.max(0, Math.min(room, MAX_LOAD)));
}

/* --------------------------------------------------------------- get card */

function GetCard({ api, onIssued }: { api: Api; onIssued: () => void }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = phone.replace(/[\s()-]/g, "");
  const valid = /^\+[1-9]\d{6,14}$/.test(clean);

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      await api.issue(clean);
      onIssued();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid items-center gap-10 pt-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-12">
      <Stage>
        <CardArt last4={null} label="Your card" amount="$0.00" />
      </Stage>
      <div>
        <h1 className="text-[clamp(2rem,4.4vw,3rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
          Get your <Glyph /> card.
          <span className="block font-normal italic text-[var(--color-muted)]">It works anywhere Visa does.</span>
        </h1>
        <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[var(--color-muted)]">
          A virtual Visa for Apple Pay, Google Pay and online checkouts. It costs $20.10, once. No monthly fee.
        </p>
        <label htmlFor="phone" className="mt-9 block text-[13px] text-[var(--color-accent)]">Your mobile number</label>
        <input
          id="phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="tel"
          placeholder="+1 415 555 0123"
          className="mt-2 w-full max-w-sm rounded-2xl border border-[var(--color-line)] px-4 py-3.5 text-[17px] outline-none focus:border-[var(--color-accent)] focus-visible:outline-none"
        />
        <p className="mt-2 text-[13px] text-[var(--color-muted)]">With the country code. The card issuer uses it for online payment checks.</p>
        {error && <p className="mt-3 text-[14px] text-[var(--color-danger)]">{error}</p>}
        <button
          disabled={!valid || busy}
          onClick={() => void issue()}
          className="mt-7 rounded-full bg-[var(--color-accent)] px-7 py-3.5 text-[15px] font-medium text-white transition-colors hover:bg-[var(--color-accent-ink)] disabled:opacity-40"
        >
          {busy ? "Getting your card" : "Get my card"}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- load panel */

function LoadPanel({
  api, card, portfolio, onStatus, onLoaded, onClose,
}: {
  api: Api; card: CardSummary; portfolio: Portfolio | null;
  onStatus: (s: string | null) => void; onLoaded: () => void; onClose?: () => void;
}) {
  const wallet = useDrawWallet();
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<Quote | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const session = useRef(`load-${crypto.randomUUID()}`);
  const loading = useRef(false);

  const onCard = Number(amount || 0);
  const firstLoad = card.balanceUsd == null || card.switchingOn;
  const min = firstLoad ? 10 : MIN_LOAD;
  const fee = Math.ceil(onCard * VIBED_FEE * 100) / 100;
  const borrow = Math.round((onCard + fee) * 100) / 100;
  const room = portfolio ? Number(cardRoom(portfolio.availableToSpendUsd)) : MAX_LOAD;
  const cap = Math.min(MAX_LOAD, room);
  const valid = onCard >= min && onCard <= cap && !card.frozen;
  const busy = phase === "loading" || phase === "waiting";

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
    }, 300);
    return () => clearTimeout(t);
  }, [valid, borrow, wallet.address]);

  async function load() {
    if (loading.current) return;
    loading.current = true;
    setPhase("loading");
    setError(null);
    const label = formatUsd(String(onCard));
    onStatus(`Loading ${label}`);
    try {
      const plan = await api.planLoad(card.id, Math.round(onCard * 100), session.current);
      const signed = await wallet.signTransaction(plan.transaction);
      const sent = await submitSigned(signed, plan.buildToken);
      setSignature(sent.signature);
      setPhase("waiting");
      onStatus(`Adding ${label} to your card`);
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
      onLoaded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("failed");
    } finally {
      session.current = `load-${crypto.randomUUID()}`;
      loading.current = false;
      onStatus(null);
    }
  }

  const hint =
    onCard === 0 ? `From $${min}${firstLoad ? " for a new card" : ""} up to ${formatUsd(String(cap))}`
    : onCard < min ? `Loads start at $${min}`
    : onCard > cap ? `You can load up to ${formatUsd(String(cap))} right now`
    : card.frozen ? "Unfreeze your card to load it"
    : `You borrow ${formatUsd(String(borrow))}, fee included`;

  return (
    <section className="rounded-[28px] lg:border lg:border-[var(--color-line)] lg:p-7">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-medium">Load your card</h2>
        {onClose && <button onClick={onClose} className="text-[14px] text-[var(--color-muted)]">Close</button>}
      </div>

      <p className={`mt-8 text-center text-[clamp(3rem,9vw,4.25rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums ${amount ? "" : "text-[var(--color-line)]"}`}>
        <span className="align-top text-[0.45em] font-medium">$</span>{amount || "0"}
      </p>
      <p className={`mt-3 text-center text-[13px] ${onCard > 0 && !valid ? "text-[var(--color-danger)]" : "text-[var(--color-muted)]"}`}>{hint}</p>

      <div className="mt-6">
        <Keypad value={amount} onChange={setAmount} disabled={busy} />
      </div>

      {valid && preview && (
        <dl className="mt-6 grid grid-cols-2 gap-y-2.5 rounded-2xl bg-[var(--color-surface)] p-4 text-[14px]">
          <dt className="text-[var(--color-muted)]">On your card</dt>
          <dd className="text-right tabular-nums">{formatUsd(String(onCard))}</dd>
          <dt className="text-[var(--color-muted)]">Card fee (3%)</dt>
          <dd className="text-right tabular-nums">{formatUsd(String(fee))}</dd>
          <dt className="text-[var(--color-muted)]">Held as security</dt>
          <dd className="text-right tabular-nums">{Number(preview.collateral.amountRequired).toFixed(4)} {preview.collateral.symbol}</dd>
          <dt className="text-[var(--color-muted)]">Interest</dt>
          <dd className="text-right tabular-nums">{Number(preview.borrow.aprPercent).toFixed(2)}% a year</dd>
          <dt className="text-[var(--color-muted)]">Sold only if {preview.collateral.symbol.replace(/x$/, "")} falls to</dt>
          <dd className="text-right tabular-nums">{formatUsd(preview.after.liquidationPriceUsd)}</dd>
        </dl>
      )}
      {previewError && valid && <p className="mt-4 text-[13px] text-[var(--color-danger)]">{previewError}</p>}

      <button
        disabled={!valid || !preview || busy}
        onClick={() => setPhase("pin")}
        className="mt-6 w-full rounded-full bg-[var(--color-accent)] py-4 text-[16px] font-medium text-white transition-colors hover:bg-[var(--color-accent-ink)] disabled:opacity-35"
      >
        {phase === "waiting" ? "Adding it to your card" : phase === "loading" ? "Loading" : `Load ${valid ? formatUsd(String(onCard)) : "card"}`}
      </button>

      {phase === "done" && <p className="mt-4 text-center text-[14px] text-[var(--color-positive)]">Loaded. Your shares are still yours.</p>}
      {phase === "failed" && error && <p className="mt-4 text-center text-[14px] text-[var(--color-danger)]">{error}</p>}
      {signature && <p className="mt-2 truncate text-center text-[12px] text-[var(--color-muted)]">Transaction {signature}</p>}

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

/* ---------------------------------------------------------------- actions */

function CardActions({ api, card, onChange, onLoad }: { api: Api; card: CardSummary; onChange: () => void; onLoad?: () => void }) {
  const [details, setDetails] = useState<Awaited<ReturnType<Api["reveal"]>> | null>(null);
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

  const pill = "shrink-0 rounded-full bg-[var(--color-surface)] px-4 py-2.5 text-[14px] font-medium transition-colors hover:bg-[var(--color-line)] disabled:opacity-40";

  return (
    <section className="mt-6">
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {onLoad && (
          <button className="shrink-0 rounded-full bg-[var(--color-accent)] px-5 py-2.5 text-[14px] font-medium text-white" onClick={onLoad}>
            Load card
          </button>
        )}
        <button className={pill} disabled={!ready || busy} onClick={() => void run(async () => {
          if (details) return setDetails(null);
          const d = await api.reveal(card.id);
          if (d.detailsUrl) window.open(d.detailsUrl, "_blank", "noopener");
          else setDetails(d);
        })}>{details ? "Hide details" : "Card details"}</button>
        <button className={pill} disabled={!ready || busy} onClick={() => void run(async () => {
          const w = await api.walletLink(card.id);
          if (w.wallet_link) setLink(w.wallet_link);
          else setNote("This card is added by hand: open your wallet app, tap +, and type in the card details.");
        })}>Add to Apple Pay</button>
        <button className={pill} disabled={busy} onClick={() => void run(async () => {
          await api.freeze(card.id, !card.frozen);
          onChange();
        })}>{card.frozen ? "Unfreeze" : "Freeze"}</button>
      </div>

      {details && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2.5 rounded-2xl bg-[var(--color-surface)] p-5 text-[14px] sm:max-w-md">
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
          <a href={link} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--color-accent)] underline underline-offset-4">Open on your phone</a>
          <span className="text-[var(--color-muted)]"> to add the card. The link works once.</span>
        </p>
      )}
      {note && <p className="mt-3 text-[14px] text-[var(--color-muted)]">{note}</p>}
    </section>
  );
}

/* ----------------------------------------------------------------- shares */

/**
 * What's behind the card. One position, one bar: today's price at the right,
 * the price at which shares would be sold at the left. A single collateral's
 * sale price is today's price divided by the health factor.
 */
function Shares({ portfolio }: { portfolio: Portfolio | null }) {
  if (!portfolio) return null;
  const hf = portfolio.healthFactor ? Number(portfolio.healthFactor) : null;
  return (
    <section className="rounded-[28px] bg-[var(--color-surface)] p-6">
      <h2 className="text-[17px] font-medium">Your shares</h2>
      {portfolio.positions.length === 0 && <p className="mt-2 text-[14px] text-[var(--color-muted)]">No shares in this wallet yet.</p>}
      {portfolio.positions.map((p) => {
        const price = Number(p.priceUsd);
        const sellAt = hf && hf > 0 && Number(portfolio.debtUsd) > 0 ? price / hf : null;
        const room = sellAt ? Math.max(0, Math.min(1, 1 - sellAt / price)) : 1;
        const name = p.symbol.replace(/x$/, "");
        return (
          <div key={p.mint} className="mt-5">
            <div className="flex items-baseline justify-between">
              <p className="text-[15px] font-medium">{Number(p.amount).toLocaleString(undefined, { maximumFractionDigits: 4 })} {p.symbol}</p>
              <p className="text-[15px] font-semibold tabular-nums">{formatUsd(p.valueUsd)}</p>
            </div>
            {sellAt ? (
              <>
                <div className="relative mt-4 h-2 rounded-full bg-white">
                  <div className="absolute inset-y-0 right-0 rounded-full bg-[var(--color-positive)]" style={{ width: `${room * 100}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-[12px] text-[var(--color-muted)]">
                  <span>Sold at {formatUsd(String(sellAt))}</span>
                  <span>{name} today {formatUsd(String(price))}</span>
                </div>
                <p className="mt-3 text-[13px] text-[var(--color-muted)]">
                  {name} would have to fall {Math.round(room * 100)}% before any shares are sold.
                </p>
              </>
            ) : (
              <p className="mt-2 text-[13px] text-[var(--color-muted)]">Nothing borrowed against these yet.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/* --------------------------------------------------------------- activity */

function Activity({ api, card }: { api: Api; card: CardSummary }) {
  const [txs, setTxs] = useState<CardTransaction[] | null>(null);
  const [codes, setCodes] = useState<{ code: string; kind: string; receivedAt: string }[]>([]);

  useEffect(() => {
    if (card.switchingOn) return;
    void api.transactions(card.id).then((r) => setTxs(r.transactions)).catch(() => setTxs([]));
    void api.codes(card.id).then((r) => setCodes(r.codes)).catch(() => {});
  }, [api, card.id, card.balanceUsd, card.switchingOn]);

  return (
    <section className="mt-12">
      {codes.length > 0 && (
        <div className="mb-8 rounded-2xl bg-[var(--color-accent-bg)] p-5">
          <p className="text-[13px] text-[var(--color-accent)]">A shop is asking for a code</p>
          {codes.map((c) => (
            <p key={c.receivedAt} className="mt-1 text-[26px] font-semibold tabular-nums tracking-[0.2em]">{c.code}</p>
          ))}
        </div>
      )}
      <h2 className="text-[17px] font-medium">Activity</h2>
      {txs && txs.length === 0 && <p className="mt-3 text-[14px] text-[var(--color-muted)]">Nothing yet. Load your card and it shows up here.</p>}
      <ul className="mt-3">
        {(txs ?? []).map((t) => {
          const topup = t.type === "topup" || t.amount_usd > 0;
          return (
            <li key={t.id} className="flex items-center gap-4 border-b border-[var(--color-line)] py-3.5 last:border-0">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${topup ? "bg-[var(--color-accent-bg)]" : "bg-[var(--color-surface)]"}`}>
                {topup ? <Glyph className="h-4" /> : <span className="text-[14px] font-semibold text-[var(--color-muted)]">{t.description.slice(0, 1)}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">{topup ? "Loaded from your shares" : t.description}</span>
                <span className="block text-[12px] text-[var(--color-muted)]">
                  {new Date(t.date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {t.decline_reason && <span className="text-[var(--color-danger)]"> · Declined: {t.decline_reason}</span>}
                </span>
              </span>
              <span className={`text-[15px] tabular-nums ${topup ? "text-[var(--color-positive)]" : ""}`}>
                {topup ? "+" : "−"}{formatUsd(String(Math.abs(t.amount_usd)))}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

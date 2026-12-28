"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUsd, type Portfolio, type Quote } from "@draw/shared";
import { useDrawWallet } from "@/lib/useDrawWallet";
import { PinSheet } from "@/components/PinSheet";
import { CardFace } from "@/components/card/CardFace";
import { Glyph } from "@/components/card/Glyph";
import { Keypad } from "@/components/card/Keypad";
import { Sheet } from "@/components/card/Sheet";
import { Account } from "@/components/card/Account";
import { Customize, DEFAULT_STYLE, loadStyle, saveStyle, type CardStyle } from "@/components/card/Customize";
import { cardApi, submitSigned, CardApiError, type CardSummary, type CardTransaction } from "@/lib/cardClient";

// Draw Card. The card sits on the page like a product photo. The balance is
// the biggest thing you read. Everything else waits until you ask for it.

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

/* ------------------------------------------------------------------ frame */

function Frame({ children, status, right }: { children: React.ReactNode; status?: string | null; right?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#fafaf9]">
      <header className="sticky top-0 z-30 bg-[#fafaf9]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 lg:px-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/draw-black.svg" alt="Draw" className="h-[18px] w-auto" />
          {status && <span className="shimmer rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--color-accent-ink)]">{status}</span>}
          <div className="flex min-w-9 justify-end">{right}</div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-28 lg:px-10">{children}</main>
    </div>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="pt-20 text-[15px] text-[var(--color-muted)]">{children}</p>;
}

/* -------------------------------------------------------------- signed out */

function SignedOut({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Frame>
      <section className="grid items-center gap-14 pt-10 lg:grid-cols-2 lg:gap-20 lg:pt-24">
        <div>
          <h1 className="text-[clamp(2.6rem,5.6vw,4.4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
            Spend your <Glyph /> shares.
            <span className="block font-normal italic text-[var(--color-muted)]">Keep every one of them.</span>
          </h1>
          <p className="mt-7 max-w-md text-[17px] leading-relaxed text-[var(--color-muted)]">
            A Visa card you load by borrowing against the stocks you own. Nothing gets sold. Pay it back when you like.
          </p>
          <button onClick={onSignIn} className="mt-10 rounded-full bg-[var(--color-ink)] px-8 py-4 text-[15px] font-medium text-white transition-opacity hover:opacity-85">
            Get started
          </button>
          <p className="mt-4 text-[13px] text-[var(--color-muted)]">Sign in with your email. No wallet or seed phrase.</p>
        </div>

        {/* Two cards, as if dropped on a table: the finishes are the pitch. */}
        <div className="relative mx-auto w-full max-w-[520px] py-10">
          <CardFace finish="midnight" className="absolute left-[8%] top-0 w-[86%] rotate-[-7deg]" />
          <CardFace finish="blue" className="relative w-[92%] translate-y-10 rotate-[4deg]" last4="0428" />
        </div>
      </section>

      <section className="mt-36 grid gap-12 sm:grid-cols-3">
        {[
          ["Load", "Pick an amount. Draw borrows it against your shares and puts it on the card, in one step."],
          ["Spend", "Tap to pay with Apple Pay or Google Pay, or use the number at any online checkout."],
          ["Keep", "Your shares stay yours. They're sold only if the price falls a long way, and you'll see exactly how far."],
        ].map(([t, d], i) => (
          <div key={t}>
            <p className="text-[13px] tabular-nums text-[var(--color-muted)]">0{i + 1}</p>
            <h3 className="mt-3 text-[22px] font-semibold tracking-tight">{t}</h3>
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
  const [card, setCard] = useState<CardSummary | null | undefined>(undefined);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [style, setStyle] = useState<CardStyle>(DEFAULT_STYLE);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [panel, setPanel] = useState<"load" | "style" | null>(null);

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

  useEffect(() => {
    if (card?.id) setStyle(loadStyle(card.id));
  }, [card?.id]);

  // A new card switches on a few minutes after its first load, with no event
  // for it, so check every 30 seconds while it's switching on.
  useEffect(() => {
    if (!card?.switchingOn) return;
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [card?.switchingOn, refresh]);

  const account = <Account address={wallet.address!} onSignOut={() => void wallet.logout()} />;

  if (card === undefined) {
    return <Frame right={account}>{error ? <Notice>{error}</Notice> : <Quiet>Loading your card</Quiet>}</Frame>;
  }
  if (card === null) {
    return (
      <Frame right={account}>
        {error && <Notice>{error}</Notice>}
        <GetCard api={api} onIssued={refresh} />
      </Frame>
    );
  }

  const owed = portfolio ? Number(portfolio.debtUsd) : 0;

  return (
    <Frame status={status} right={account}>
      {error && <Notice>{error}</Notice>}

      <div className="grid gap-12 pt-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-20 lg:pt-14">
        {/* The card, on the page itself. */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <CardFace finish={style.finish} doodle={style.doodle} last4={card.last4} frozen={card.frozen} className="mx-auto max-w-[540px]" />
          <button onClick={() => setPanel("style")} className="mx-auto mt-6 flex items-center gap-2 text-[14px] font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]">
            <Glyph tone="black" className="h-3.5 opacity-70" /> Make it yours
          </button>
        </div>

        <div className="min-w-0">
          <p className="text-[14px] text-[var(--color-muted)]">{card.frozen ? "Card frozen" : card.switchingOn ? "Card switching on" : "Card balance"}</p>
          <p className="mt-1 text-[clamp(3rem,7vw,4.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">
            {formatUsd(String(card.balanceUsd ?? 0))}
          </p>
          <p className="mt-4 text-[15px] text-[var(--color-muted)]">
            {card.switchingOn
              ? "It switches on a few minutes after its first load. This page checks for you."
              : owed > 0
                ? <>Borrowed against your shares so far: <span className="text-[var(--color-ink)] tabular-nums">{formatUsd(String(owed))}</span></>
                : "Load it from your shares. Nothing gets sold."}
          </p>

          <CardActions api={api} card={card} onLoad={() => setPanel("load")} onChange={refresh} />
          <Shares portfolio={portfolio} />
          <Activity api={api} card={card} />
        </div>
      </div>

      <Sheet open={panel === "load"} onClose={() => setPanel(null)} title="Load your card">
        <LoadPanel api={api} card={card} portfolio={portfolio} onStatus={setStatus} onLoaded={() => { void refresh(); void refreshPortfolio(); }} />
      </Sheet>

      <Sheet open={panel === "style"} onClose={() => setPanel(null)} title="Make it yours">
        <Customize
          initial={style}
          last4={card.last4}
          onSave={(s) => {
            saveStyle(card.id, s);
            setStyle(s);
            setPanel(null);
          }}
        />
      </Sheet>
    </Frame>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="mt-6 text-[14px] text-[var(--color-danger)]">{children}</p>;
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
    <section className="grid items-center gap-14 pt-10 lg:grid-cols-2 lg:gap-20 lg:pt-20">
      <CardFace className="mx-auto max-w-[540px]" />
      <div>
        <h1 className="text-[clamp(2.2rem,4.6vw,3.4rem)] font-semibold leading-[1.04] tracking-[-0.04em]">
          Get your <Glyph /> card.
          <span className="block font-normal italic text-[var(--color-muted)]">It works anywhere Visa does.</span>
        </h1>
        <p className="mt-5 max-w-md text-[16px] leading-relaxed text-[var(--color-muted)]">
          A virtual Visa for Apple Pay, Google Pay and online checkouts. $20.10 once, no monthly fee.
        </p>
        <label htmlFor="phone" className="mt-10 block text-[14px] font-medium">Your mobile number</label>
        <input
          id="phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="tel"
          placeholder="+1 415 555 0123"
          className="mt-2 w-full max-w-sm border-b-2 border-[var(--color-line)] bg-transparent py-3 text-[22px] tabular-nums outline-none transition-colors focus:border-[var(--color-ink)] focus-visible:outline-none"
        />
        <p className="mt-3 text-[13px] text-[var(--color-muted)]">Include the country code. The card issuer texts it for online payment checks.</p>
        {error && <p className="mt-3 text-[14px] text-[var(--color-danger)]">{error}</p>}
        <button
          disabled={!valid || busy}
          onClick={() => void issue()}
          className="mt-9 rounded-full bg-[var(--color-ink)] px-8 py-4 text-[15px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-30"
        >
          {busy ? "Getting your card" : "Get my card"}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- load panel */

function LoadPanel({
  api, card, portfolio, onStatus, onLoaded,
}: {
  api: Api; card: CardSummary; portfolio: Portfolio | null;
  onStatus: (s: string | null) => void; onLoaded: () => void;
}) {
  const wallet = useDrawWallet();
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<Quote | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const session = useRef(`load-${crypto.randomUUID()}`);
  const loading = useRef(false);
  const [loaded, setLoaded] = useState<string | null>(null);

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
      await submitSigned(signed, plan.buildToken);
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
      setLoaded(label);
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
    onCard === 0 ? `From $${min} up to ${formatUsd(String(cap))}`
    : onCard < min ? `Loads start at $${min}${firstLoad ? " for a new card" : ""}`
    : onCard > cap ? `You can load up to ${formatUsd(String(cap))} right now`
    : card.frozen ? "Unfreeze your card to load it"
    : `You borrow ${formatUsd(String(borrow))}, the 3% card fee included`;

  if (phase === "done") {
    return (
      <div className="py-10 text-center">
        <Glyph className="h-10" />
        <p className="mt-6 text-[34px] font-semibold leading-tight tracking-[-0.03em]">{loaded} is on your card.</p>
        <p className="mt-2 text-[15px] text-[var(--color-muted)]">Every share is still yours.</p>
        <button onClick={() => setPhase("idle")} className="mt-8 text-[14px] font-medium text-[var(--color-accent)]">Load more</button>
      </div>
    );
  }

  if (phase === "pin" || phase === "loading") {
    return (
      <PinSheet
        inline
        open
        title={`Load ${formatUsd(String(onCard))}`}
        subtitle={`You borrow ${formatUsd(String(borrow))} against your shares`}
        busy={phase === "loading"}
        error={null}
        onConfirm={() => void load()}
        onCancel={() => setPhase("idle")}
      />
    );
  }

  return (
    <div>
      <p className={`mt-6 text-center text-[clamp(3.2rem,12vw,4.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums ${amount ? "" : "text-[#d4d6dc]"}`}>
        <span className="mr-0.5 align-[0.55em] text-[0.42em] font-medium">$</span>{amount || "0"}
      </p>
      <p className={`mt-3 min-h-5 text-center text-[13px] ${onCard > 0 && !valid ? "text-[var(--color-danger)]" : "text-[var(--color-muted)]"}`}>{hint}</p>

      <div className="mt-6">
        <Keypad value={amount} onChange={setAmount} disabled={busy} />
      </div>

      {valid && preview && (
        <dl className="mt-6 divide-y divide-[var(--color-line)] text-[14px]">
          {[
            ["Shares held as security", `${Number(preview.collateral.amountRequired).toFixed(4)} ${preview.collateral.symbol}`],
            ["Interest", `${Number(preview.borrow.aprPercent).toFixed(2)}% a year`],
            [`Sold only if ${preview.collateral.symbol.replace(/x$/, "")} falls to`, formatUsd(preview.after.liquidationPriceUsd)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between py-2.5">
              <dt className="text-[var(--color-muted)]">{k}</dt>
              <dd className="tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {previewError && valid && <p className="mt-4 text-[13px] text-[var(--color-danger)]">{previewError}</p>}
      {phase === "failed" && error && <p className="mt-4 text-center text-[14px] text-[var(--color-danger)]">{error}</p>}

      <button
        disabled={!valid || !preview || busy}
        onClick={() => setPhase("pin")}
        className="mt-6 w-full rounded-full bg-[var(--color-accent)] py-4 text-[16px] font-medium text-white transition-colors hover:bg-[var(--color-accent-ink)] disabled:opacity-30"
      >
        {phase === "waiting" ? "Adding it to your card" : `Load ${valid ? formatUsd(String(onCard)) : ""}`.trim()}
      </button>

    </div>
  );
}

/* ---------------------------------------------------------------- actions */

const ICONS: Record<string, React.ReactNode> = {
  load: <path d="M12 5v14M5 12h14" />,
  details: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  wallet: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></>,
  freeze: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};

function Action({ icon, label, onClick, disabled, primary }: { icon: string; label: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="group flex w-[72px] flex-col items-center gap-2 disabled:opacity-35">
      <span className={`grid h-14 w-14 place-items-center rounded-full transition-colors ${primary ? "bg-[var(--color-accent)] text-white group-hover:bg-[var(--color-accent-ink)]" : "bg-[#eeeef0] text-[var(--color-ink)] group-hover:bg-[#e4e4e8]"}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[icon]}</svg>
      </span>
      <span className="text-[13px] font-medium">{label}</span>
    </button>
  );
}

function CardActions({ api, card, onLoad, onChange }: { api: Api; card: CardSummary; onLoad: () => void; onChange: () => void }) {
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

  return (
    <section className="mt-10">
      <div className="flex gap-3 sm:gap-5">
        <Action icon="load" label="Load" primary onClick={onLoad} disabled={card.frozen} />
        <Action icon="details" label={details ? "Hide" : "Details"} disabled={!ready || busy} onClick={() => void run(async () => {
          if (details) return setDetails(null);
          const d = await api.reveal(card.id);
          if (d.detailsUrl) window.open(d.detailsUrl, "_blank", "noopener");
          else setDetails(d);
        })} />
        <Action icon="wallet" label="Apple Pay" disabled={!ready || busy} onClick={() => void run(async () => {
          const w = await api.walletLink(card.id);
          if (w.wallet_link) setLink(w.wallet_link);
          else setNote("This card is added by hand: open your wallet app, tap +, and type in the card details.");
        })} />
        <Action icon="freeze" label={card.frozen ? "Unfreeze" : "Freeze"} disabled={busy} onClick={() => void run(async () => {
          await api.freeze(card.id, !card.frozen);
          onChange();
        })} />
      </div>

      {details && (
        <dl className="pop-in mt-8 divide-y divide-[var(--color-line)] text-[15px]">
          {[
            ["Card number", details.number?.replace(/(\d{4})(?=\d)/g, "$1 ")],
            ["Expires", details.expiry],
            ["CVV", details.cvv],
            ...(details.billingAddress ? [["Billing address", details.billingAddress]] : []),
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-6 py-3">
              <dt className="text-[var(--color-muted)]">{k}</dt>
              <dd className="text-right tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {link && (
        <p className="mt-6 text-[14px]">
          <a href={link} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--color-accent)] underline underline-offset-4">Open this on your phone</a>
          <span className="text-[var(--color-muted)]"> to add the card. The link works once.</span>
        </p>
      )}
      {note && <p className="mt-6 text-[14px] text-[var(--color-muted)]">{note}</p>}
    </section>
  );
}

/* ----------------------------------------------------------------- shares */

/**
 * What's behind the card. One bar: today's price at the right, the price at
 * which shares would be sold at the left. With a single collateral, the sale
 * price is today's price divided by the health factor.
 */
function Shares({ portfolio }: { portfolio: Portfolio | null }) {
  if (!portfolio || portfolio.positions.length === 0) return null;
  const hf = portfolio.healthFactor ? Number(portfolio.healthFactor) : null;
  return (
    <section className="mt-16">
      <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">Behind your card</h2>
      {portfolio.positions.map((p) => {
        const price = Number(p.priceUsd);
        const sellAt = hf && hf > 0 && Number(portfolio.debtUsd) > 0 ? price / hf : null;
        const room = sellAt ? Math.max(0, Math.min(1, 1 - sellAt / price)) : 1;
        const name = p.symbol.replace(/x$/, "");
        return (
          <div key={p.mint} className="mt-5">
            <div className="flex items-baseline justify-between">
              <p className="text-[17px] font-medium">{Number(p.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })} {name} shares</p>
              <p className="text-[17px] font-semibold tabular-nums">{formatUsd(p.valueUsd)}</p>
            </div>
            {sellAt ? (
              <>
                <div className="relative mt-5 h-1.5 rounded-full bg-[#e9e9ec]">
                  <div className="absolute inset-y-0 right-0 rounded-full bg-[var(--color-positive)]" style={{ width: `${room * 100}%` }} />
                </div>
                <div className="mt-2.5 flex justify-between text-[13px] text-[var(--color-muted)] tabular-nums">
                  <span>Sold at {formatUsd(String(sellAt))}</span>
                  <span>Today {formatUsd(String(price))}</span>
                </div>
                <p className="mt-3 text-[14px] text-[var(--color-muted)]">{name} would have to fall {Math.round(room * 100)}% before any shares are sold.</p>
              </>
            ) : (
              <p className="mt-2 text-[14px] text-[var(--color-muted)]">Nothing borrowed against them yet.</p>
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
    <section className="mt-16">
      {codes.length > 0 && (
        <div className="mb-10">
          <p className="text-[13px] font-medium text-[var(--color-accent)]">A shop is asking for this code</p>
          {codes.map((c) => (
            <p key={c.receivedAt} className="mt-1 text-[32px] font-semibold tabular-nums tracking-[0.18em]">{c.code}</p>
          ))}
        </div>
      )}
      <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">Activity</h2>
      {txs && txs.length === 0 && <p className="mt-4 text-[15px] text-[var(--color-muted)]">Nothing yet. Your first load shows up here.</p>}
      <ul className="mt-2">
        {(txs ?? []).map((t) => {
          const topup = t.type === "topup" || t.amount_usd > 0;
          return (
            <li key={t.id} className="flex items-center gap-4 py-3.5">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${topup ? "bg-[var(--color-accent-bg)]" : "bg-[#eeeef0]"}`}>
                {topup ? <Glyph className="h-[18px]" /> : <span className="text-[15px] font-semibold text-[var(--color-muted)]">{t.description.slice(0, 1)}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{topup ? "Loaded from your shares" : t.description}</span>
                <span className="block text-[13px] text-[var(--color-muted)]">
                  {new Date(t.date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {t.decline_reason && <span className="text-[var(--color-danger)]"> · Declined: {t.decline_reason}</span>}
                </span>
              </span>
              <span className={`text-[15px] font-medium tabular-nums ${topup ? "text-[var(--color-positive)]" : ""}`}>
                {topup ? "+" : "−"}{formatUsd(String(Math.abs(t.amount_usd)))}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

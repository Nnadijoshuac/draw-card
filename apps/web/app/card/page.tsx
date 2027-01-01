"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatUsd, type Portfolio, type Quote } from "@draw/shared";
import { useDrawWallet } from "@/lib/useDrawWallet";
import { PinSheet } from "@/components/PinSheet";
import { CardFace, FINISHES } from "@/components/card/CardFace";
import { Glyph } from "@/components/card/Glyph";
import { Keypad } from "@/components/card/Keypad";
import { Sheet } from "@/components/card/Sheet";
import { Account } from "@/components/card/Account";
import { AddFunds } from "@/components/card/AddFunds";
import { RepayPanel, WithdrawPanel } from "@/components/card/MoneyPanels";
import { Customize, DEFAULT_STYLE, loadStyle, saveStyle, type CardStyle } from "@/components/card/Customize";
import { cardApi, submitSigned, CardApiError, type CardSummary, type CardTransaction } from "@/lib/cardClient";

// Draw Card. The card sits on the page like a product photo. The balance is
// the biggest thing you read. Everything else waits until you ask for it.

const VIBED_FEE = 0.03;
const MIN_LOAD = 9;
const MAX_LOAD = 799;
const TEST_COPY = process.env.NEXT_PUBLIC_DRAW_TEST_COPY === "true";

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
            A virtual card you load by borrowing against the stocks you own. Nothing gets sold. Pay it back when you like.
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

type Tab = "home" | "card";
type Txs = { txs: CardTransaction[] | null; codes: { code: string; kind: string; receivedAt: string }[] };

function SignedIn() {
  const wallet = useDrawWallet();
  const api = useMemo(() => cardApi(wallet.cardAuth), [wallet.cardAuth]);
  const [card, setCard] = useState<CardSummary | null | undefined>(undefined);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [style, setStyle] = useState<CardStyle>(DEFAULT_STYLE);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [panel, setPanel] = useState<"load" | "style" | "add" | "repay" | "withdraw" | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [activity, setActivity] = useState<Txs>({ txs: null, codes: [] });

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

  // On the test copy a new visitor gets test shares, so they can load a card
  // without owning any. The server only tops up an empty account.
  const [gift, setGift] = useState<string | null>(null);
  useEffect(() => {
    if (!TEST_COPY || !wallet.address) return;
    const key = `draw-card-test-shares:${wallet.address}`;
    if (localStorage.getItem(key)) return;
    void fetch("/api/try", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner: wallet.address }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { funded?: boolean } | null) => {
        if (!b) return;
        localStorage.setItem(key, "1");
        if (b.funded) {
          setGift("You have 5 test Nvidia shares and $100 of test USDC to try it with.");
          void refreshPortfolio();
        }
      })
      .catch(() => {});
  }, [wallet.address, refreshPortfolio]);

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

  // Both screens show the same history, so it's read once, here.
  useEffect(() => {
    if (!card || card.switchingOn) return;
    void api.transactions(card.id).then((r) => setActivity((a) => ({ ...a, txs: r.transactions }))).catch(() => setActivity((a) => ({ ...a, txs: [] })));
    void api.codes(card.id).then((r) => setActivity((a) => ({ ...a, codes: r.codes }))).catch(() => {});
  }, [api, card?.id, card?.balanceUsd, card?.switchingOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const account = <Account address={wallet.address!} onAdd={() => setPanel("add")} onSignOut={() => void wallet.logout()} />;

  if (card === undefined) {
    return <Frame right={account}>{error ? <Notice>{error}</Notice> : <Quiet>Loading your card</Quiet>}</Frame>;
  }
  if (card === null) {
    return (
      <Frame right={account}>
        {error && <Notice>{error}</Notice>}
        {gift && <p className="mt-6 text-[14px] text-[var(--color-accent-ink)]">{gift}</p>}
        <GetCard api={api} onIssued={refresh} />
      </Frame>
    );
  }

  return (
    <Shell tab={tab} onTab={setTab} status={status} account={account}>
      {error && <Notice>{error}</Notice>}
      {gift && <p className="mt-6 text-[14px] text-[var(--color-accent-ink)]">{gift}</p>}
      {tab === "home" ? (
        <HomeView card={card} style={style} portfolio={portfolio} activity={activity} onPanel={setPanel} onOpenCard={() => setTab("card")} />
      ) : (
        <CardView api={api} card={card} style={style} activity={activity} onLoad={() => setPanel("load")} onCustomize={() => setPanel("style")} onChange={refresh} />
      )}

      <Sheet open={panel === "load"} onClose={() => setPanel(null)} title="Load your card">
        <LoadPanel api={api} card={card} portfolio={portfolio} onStatus={setStatus} onLoaded={() => { void refresh(); void refreshPortfolio(); }} />
      </Sheet>

      <Sheet open={panel === "add"} onClose={() => setPanel(null)} title="Add shares or USDC">
        <AddFunds address={wallet.address!} shareSymbol={portfolio?.positions[0]?.symbol ?? "xStocks"} />
      </Sheet>

      <Sheet open={panel === "repay"} onClose={() => setPanel(null)} title="Pay back">
        {portfolio && <RepayPanel portfolio={portfolio} onDone={() => void refreshPortfolio()} onAddFunds={() => setPanel("add")} />}
      </Sheet>

      <Sheet open={panel === "withdraw"} onClose={() => setPanel(null)} title="Take shares back">
        {portfolio && <WithdrawPanel portfolio={portfolio} onDone={() => void refreshPortfolio()} />}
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
    </Shell>
  );
}

/* ------------------------------------------------------------------ shell */

// The layout people already know from card apps: a sidebar on a desktop, a
// tab bar on a phone, and two places. Home is your money. Card is the card.

const NAV: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "home", label: "Home", icon: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z" /> },
  { id: "card", label: "Card", icon: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19" /></> },
];

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function Shell({ tab, onTab, status, account, children }: { tab: Tab; onTab: (t: Tab) => void; status: string | null; account: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f3f3f1]">
      <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col px-5 py-7 lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/draw-black.svg" alt="Draw" className="ml-3 h-[19px] w-auto self-start" />
        <nav className="mt-10 flex flex-col gap-1">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => onTab(n.id)}
              aria-current={tab === n.id ? "page" : undefined}
              className={`flex items-center gap-3 rounded-full px-3 py-2.5 text-[15px] font-medium transition-colors ${tab === n.id ? "bg-white text-[var(--color-ink)]" : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"}`}
            >
              <NavIcon>{n.icon}</NavIcon>
              {n.label}
            </button>
          ))}
        </nav>
      </aside>

      <div className="lg:pl-[232px]">
        <header className="sticky top-0 z-30 bg-[#f3f3f1]/90 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1080px] items-center justify-between px-5 lg:h-20 lg:px-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/draw-black.svg" alt="Draw" className="h-[17px] w-auto lg:hidden" />
            <h1 className="hidden text-[22px] font-semibold tracking-[-0.02em] lg:block">{tab === "home" ? "Home" : "Your card"}</h1>
            <div className="flex items-center gap-3">
              {status && <span className="shimmer rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--color-accent-ink)]">{status}</span>}
              {account}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1080px] px-5 pb-32 lg:px-10 lg:pb-16">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-[#e6e6e3] bg-white/95 pb-[max(env(safe-area-inset-bottom),10px)] pt-2 backdrop-blur-md lg:hidden">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => onTab(n.id)} className={`flex w-24 flex-col items-center gap-1 py-1 text-[12px] font-medium ${tab === n.id ? "text-[var(--color-ink)]" : "text-[#a3a3a8]"}`}>
            <NavIcon>{n.icon}</NavIcon>
            {n.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** One fact, one number. Tiles sit on the page and never inside each other. */
function Tile({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-[24px] bg-white p-5 lg:p-6 ${className}`}>{children}</section>;
}

function TileLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-[14px] font-medium text-[var(--color-muted)]">{children}</h2>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------- home */

function HomeView({ card, style, portfolio, activity, onPanel, onOpenCard }: {
  card: CardSummary; style: CardStyle; portfolio: Portfolio | null; activity: Txs; onPanel: (p: "load" | "add" | "repay" | "withdraw") => void; onOpenCard: () => void;
}) {
  const owed = portfolio ? Number(portfolio.debtUsd) : 0;
  const room = portfolio ? cardRoom(portfolio.availableToSpendUsd) : null;
  const position = portfolio?.positions[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
      <div className="min-w-0 space-y-5">
        <div className="pb-3 pt-4 lg:pt-2">
          <p className="text-[14px] text-[var(--color-muted)]">{card.frozen ? "Card frozen" : card.switchingOn ? "Card switching on" : "Card balance"}</p>
          <p className="mt-1 text-[clamp(3rem,8vw,4.25rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">{formatUsd(String(card.balanceUsd ?? 0))}</p>
          {card.switchingOn && <p className="mt-3 text-[14px] text-[var(--color-muted)]">It switches on a few minutes after its first load. This page checks for you.</p>}
          <div className="mt-6 flex gap-2.5 sm:gap-3">
            <button onClick={() => onPanel("load")} disabled={card.frozen} className="flex-[1.3] rounded-full bg-[var(--color-accent)] py-3.5 text-[15px] font-medium text-white transition-colors hover:bg-[var(--color-accent-ink)] disabled:opacity-35 sm:flex-none sm:px-9">
              Load card
            </button>
            <button onClick={() => onPanel("repay")} disabled={owed <= 0} className="flex-1 rounded-full bg-white py-3.5 text-[15px] font-medium transition-colors hover:bg-[#ebebe8] disabled:opacity-40 sm:flex-none sm:px-8">
              Pay back
            </button>
            <button onClick={() => onPanel("add")} className="flex-1 rounded-full bg-white py-3.5 text-[15px] font-medium transition-colors hover:bg-[#ebebe8] sm:flex-none sm:px-8">
              Add
            </button>
          </div>
        </div>

        <Codes codes={activity.codes} />

        {/* The card, small, on a phone. On a desktop it has its own column. */}
        <button onClick={onOpenCard} className="flex w-full items-center gap-4 rounded-[24px] bg-white p-4 text-left lg:hidden">
          <span className="block h-[51px] w-20 shrink-0 overflow-hidden rounded-[6px]">
            <span className="block w-[320px] origin-top-left scale-[0.25]">
              <CardFace finish={style.finish} doodle={style.doodle} frozen={card.frozen} />
            </span>
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-medium">Draw Visa{card.last4 ? ` ••${card.last4}` : ""}</span>
            <span className="block text-[13px] text-[var(--color-muted)]">{card.frozen ? "Frozen" : "Apple Pay, Google Pay, online"}</span>
          </span>
          <Chevron />
        </button>

        {portfolio && (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            <Tile>
              <TileLabel>Your shares</TileLabel>
              <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{formatUsd(portfolio.positions.reduce((t, p) => t + Number(p.valueUsd), 0).toFixed(2))}</p>
              {position && <p className="mt-1 text-[13px] text-[var(--color-muted)] tabular-nums">{Number(position.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })} {position.symbol.replace(/x$/, "")}</p>}
              {Number(portfolio.depositedUsd) > 0 && (
                <button onClick={() => onPanel("withdraw")} className="mt-3 text-[14px] font-medium text-[var(--color-accent)]">Take back</button>
              )}
            </Tile>
            <Tile>
              <TileLabel>Borrowed</TileLabel>
              <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{formatUsd(String(owed))}</p>
              {owed > 0 ? (
                <button onClick={() => onPanel("repay")} className="mt-1 text-[14px] font-medium text-[var(--color-accent)]">Pay back any time</button>
              ) : (
                <p className="mt-1 text-[13px] text-[var(--color-muted)]">Nothing owed</p>
              )}
            </Tile>
            <Tile className="col-span-2 sm:col-span-1">
              <TileLabel>You can still load</TileLabel>
              <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{room ? formatUsd(room) : "—"}</p>
              <p className="mt-1 text-[13px] text-[var(--color-muted)]">Nothing gets sold</p>
            </Tile>
          </div>
        )}

        <Safety portfolio={portfolio} />

        <Tile>
          <ActivityList activity={activity} limit={5} title="Recent activity" />
        </Tile>
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-24">
          <button onClick={onOpenCard} className="block w-full transition-transform duration-300 hover:-translate-y-1">
            <CardFace finish={style.finish} doodle={style.doodle} last4={card.last4} frozen={card.frozen} />
          </button>
          <p className="mt-5 text-center text-[14px] text-[var(--color-muted)]">
            Draw Visa{card.last4 ? ` ••${card.last4}` : ""} · {FINISH_NAME[style.finish]}
          </p>
        </div>
      </aside>
    </div>
  );
}

const FINISH_NAME = Object.fromEntries(FINISHES.map((f) => [f.id, f.name])) as Record<CardStyle["finish"], string>;

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#b5b5ba]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/**
 * What keeps the shares safe. One bar: today's price at the right, the price
 * at which shares would be sold at the left. With a single collateral, the
 * sale price is today's price divided by the health factor.
 */
function Safety({ portfolio }: { portfolio: Portfolio | null }) {
  const p = portfolio?.positions[0];
  if (!portfolio || !p) return null;
  const hf = portfolio.healthFactor ? Number(portfolio.healthFactor) : null;
  const price = Number(p.priceUsd);
  const sellAt = hf && hf > 0 && Number(portfolio.debtUsd) > 0 ? price / hf : null;
  if (!sellAt) return null;
  const room = Math.max(0, Math.min(1, 1 - sellAt / price));
  const name = p.symbol.replace(/x$/, "");
  return (
    <Tile>
      <TileLabel right={<span className="rounded-full bg-[var(--color-positive-bg)] px-2.5 py-1 text-[12px] font-medium text-[var(--color-positive)]">Safe</span>}>
        How far {name} can fall
      </TileLabel>
      <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em]">{Math.round(room * 100)}% before any share is sold</p>
      <div className="relative mt-5 h-2 rounded-full bg-[#ececea]">
        <div className="absolute inset-y-0 right-0 rounded-full bg-[var(--color-positive)]" style={{ width: `${room * 100}%` }} />
      </div>
      <div className="mt-2.5 flex justify-between text-[13px] text-[var(--color-muted)] tabular-nums">
        <span>Sold at {formatUsd(String(sellAt))}</span>
        <span>Today {formatUsd(String(price))}</span>
      </div>
    </Tile>
  );
}

function Codes({ codes }: { codes: Txs["codes"] }) {
  if (codes.length === 0) return null;
  return (
    <Tile className="bg-[var(--color-accent)] text-white">
      <p className="text-[14px] font-medium opacity-80">A shop is asking for this code</p>
      {codes.map((c) => (
        <p key={c.receivedAt} className="mt-1 text-[32px] font-semibold tabular-nums tracking-[0.18em]">{c.code}</p>
      ))}
    </Tile>
  );
}

/* ------------------------------------------------------------------- card */

const ICONS: Record<string, React.ReactNode> = {
  load: <path d="M12 5v14M5 12h14" />,
  details: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  freeze: <><path d="M12 2v20M4.9 6.5l14.2 11M4.9 17.5l14.2-11" /></>,
  style: <><path d="M4 20c2-1 3.5-3.5 6-6l7.5-7.5a2.1 2.1 0 0 0-3-3L7 11c-2.5 2.5-5 4-6 6" /><path d="m13 6 5 5" /></>,
};

function Control({ icon, label, onClick, disabled, on }: { icon: string; label: string; onClick: () => void; disabled?: boolean; on?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="group flex flex-1 flex-col items-center gap-2 disabled:opacity-35 sm:w-[84px] sm:flex-none">
      <span className={`grid h-14 w-14 place-items-center rounded-full transition-colors ${on ? "bg-[var(--color-ink)] text-white" : "bg-white text-[var(--color-ink)] group-hover:bg-[#ebebe8]"}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[icon]}</svg>
      </span>
      <span className="text-[13px] font-medium">{label}</span>
    </button>
  );
}

function CardView({ api, card, style, activity, onLoad, onCustomize, onChange }: {
  api: Api; card: CardSummary; style: CardStyle; activity: Txs; onLoad: () => void; onCustomize: () => void; onChange: () => void;
}) {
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

  const reveal = () => run(async () => {
    if (details) return setDetails(null);
    const d = await api.reveal(card.id);
    if (d.detailsUrl) window.open(d.detailsUrl, "_blank", "noopener");
    else setDetails(d);
  });

  return (
    <div className="grid gap-8 pt-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 lg:pt-2">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <CardFace finish={style.finish} doodle={style.doodle} last4={card.last4} frozen={card.frozen} className="mx-auto max-w-[480px]" />
        <div className="mx-auto mt-8 flex max-w-[480px] justify-between sm:justify-center sm:gap-4">
          <Control icon="load" label="Load" onClick={onLoad} disabled={card.frozen} />
          <Control icon="details" label={details ? "Hide" : "Details"} onClick={() => void reveal()} disabled={!ready || busy} on={!!details} />
          <Control icon="freeze" label={card.frozen ? "Unfreeze" : "Freeze"} onClick={() => void run(async () => { await api.freeze(card.id, !card.frozen); onChange(); })} disabled={busy} on={card.frozen} />
          <Control icon="style" label="Make it yours" onClick={onCustomize} />
        </div>
        <button
          disabled={!ready || busy}
          onClick={() => void run(async () => {
            const w = await api.walletLink(card.id);
            if (w.wallet_link) setLink(w.wallet_link);
            else setNote("This card is added by hand: open your wallet app, tap +, and type in the card details.");
          })}
          className="mx-auto mt-7 flex w-full max-w-[480px] items-center justify-center gap-2 rounded-full bg-black py-3.5 text-[15px] font-medium text-white disabled:opacity-35"
        >
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1ZM13.9 5c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5Z" /></svg>
          Add to Apple Wallet
        </button>
        {link && (
          <p className="mx-auto mt-4 max-w-[480px] text-center text-[14px]">
            <a href={link} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--color-accent)] underline underline-offset-4">Open this on your phone</a>
            <span className="text-[var(--color-muted)]"> to add the card. The link works once.</span>
          </p>
        )}
        {note && <p className="mx-auto mt-4 max-w-[480px] text-center text-[14px] text-[var(--color-muted)]">{note}</p>}
      </div>

      <div className="min-w-0 space-y-5">
        <Codes codes={activity.codes} />
        <Tile>
          <TileLabel>Card details</TileLabel>
          <dl className="mt-2 divide-y divide-[#efefed] text-[15px]">
            {[
              ["Card number", details?.number?.replace(/(\d{4})(?=\d)/g, "$1 ") ?? `•••• •••• •••• ${card.last4 ?? "····"}`],
              ["Expires", details?.expiry ?? "••/••"],
              ["CVV", details?.cvv ?? "•••"],
              ...(details?.billingAddress ? [["Billing address", details.billingAddress]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-6 py-3.5">
                <dt className="text-[var(--color-muted)]">{k}</dt>
                <dd className="text-right tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {!details && (
            <button onClick={() => void reveal()} disabled={!ready || busy} className="mt-2 text-[14px] font-medium text-[var(--color-accent)] disabled:opacity-35">
              Show details
            </button>
          )}
        </Tile>
        <Tile>
          <ActivityList activity={activity} title="Card activity" />
        </Tile>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- activity */

function ActivityList({ activity, limit, title }: { activity: Txs; limit?: number; title: string }) {
  const [all, setAll] = useState(false);
  const txs = activity.txs ?? [];
  const shown = limit && !all ? txs.slice(0, limit) : txs;
  return (
    <>
      <TileLabel right={limit && txs.length > limit ? <button onClick={() => setAll((a) => !a)} className="text-[14px] font-medium text-[var(--color-accent)]">{all ? "Show less" : "See all"}</button> : null}>
        {title}
      </TileLabel>
      {activity.txs && txs.length === 0 && <p className="mt-4 text-[15px] text-[var(--color-muted)]">Nothing yet. Your first load shows up here.</p>}
      <ul className="mt-1">
        {shown.map((t) => {
          const topup = t.type === "topup" || t.amount_usd > 0;
          return (
            <li key={t.id} className="flex items-center gap-4 py-3">
              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${topup ? "bg-[var(--color-accent-bg)]" : "bg-[#f1f1ef]"}`}>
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
    </>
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
  // The test card never texts anyone, so the test copy fills a made-up number in.
  const [phone, setPhone] = useState(TEST_COPY ? "+1 415 555 0123" : "");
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
          <span className="block font-normal italic text-[var(--color-muted)]">Tap to pay, or pay online.</span>
        </h1>
        <p className="mt-5 max-w-md text-[16px] leading-relaxed text-[var(--color-muted)]">
          A virtual card for Apple Pay, Google Pay and online checkouts. $20.10 once, no monthly fee.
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
        <p className="mt-3 text-[13px] text-[var(--color-muted)]">{TEST_COPY ? "This is a test card, so any number works and nothing is texted." : "Include the country code. The card issuer texts it for online payment checks."}</p>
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


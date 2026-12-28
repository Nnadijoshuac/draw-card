"use client";

import { useRef, useState } from "react";
import { formatUsd, type Portfolio } from "@draw/shared";
import { useDrawWallet } from "@/lib/useDrawWallet";
import { submitSigned } from "@/lib/cardClient";
import { PinSheet } from "@/components/PinSheet";
import { Keypad } from "./Keypad";
import { Glyph } from "./Glyph";

// Getting out. Paying back and taking shares back are separate on purpose:
// Kamino releases shares only once the loan no longer needs them.

type Phase = "idle" | "pin" | "working" | "done" | "failed";

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "That didn't go through. Nothing moved.");
  return json;
}

export function RepayPanel({ portfolio, onDone, onAddFunds }: { portfolio: Portfolio; onDone: () => void; onAddFunds: () => void }) {
  const wallet = useDrawWallet();
  const owed = Number(portfolio.debtUsd);
  const cash = Number(portfolio.cashUsd);
  const [amount, setAmount] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<string | null>(null);
  const busy = useRef(false);

  // Empty means "all of it": the server then asks Kamino for everything owed
  // when the transaction runs, so interest added while you sign leaves no dust.
  const all = amount === "";
  const value = all ? owed : Number(amount);
  const valid = owed > 0 && value > 0 && value <= owed + 0.005 && value <= cash + 0.005;

  async function repay() {
    if (busy.current || !wallet.address) return;
    busy.current = true;
    setPhase("working");
    setError(null);
    try {
      const plan = await post<{ transaction: string; buildToken: string; repaidUsd: string }>("/api/repay", {
        owner: wallet.address,
        ...(all ? {} : { amountMinor: Math.round(value * 100) }),
      });
      const signed = await wallet.signTransaction(plan.transaction);
      await submitSigned(signed, plan.buildToken, "That payment didn't go through. Nothing moved.");
      setPaid(formatUsd(plan.repaidUsd));
      setPhase("done");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("failed");
    } finally {
      busy.current = false;
    }
  }

  if (owed <= 0) return <p className="py-8 text-center text-[15px] text-[var(--color-muted)]">You don't owe anything. Every share is yours to take back.</p>;

  if (phase === "done") {
    return (
      <div className="py-10 text-center">
        <Glyph className="h-10" />
        <p className="mt-6 text-[30px] font-semibold leading-tight tracking-[-0.03em]">{paid} paid back.</p>
        <p className="mt-2 text-[15px] text-[var(--color-muted)]">Your shares can come back to your wallet now.</p>
      </div>
    );
  }

  if (phase === "pin" || phase === "working") {
    return (
      <PinSheet inline open title={`Pay back ${formatUsd(String(value))}`} subtitle="From the USDC in your wallet" busy={phase === "working"} error={null} onConfirm={() => void repay()} onCancel={() => setPhase("idle")} />
    );
  }

  return (
    <div>
      <p className={`mt-6 text-center text-[clamp(3.2rem,12vw,4.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums`}>
        <span className="mr-0.5 align-[0.55em] text-[0.42em] font-medium">$</span>{all ? owed.toFixed(2) : amount}
      </p>
      <p className="mt-3 text-center text-[13px] text-[var(--color-muted)]">
        {all ? "Everything you owe" : value > owed ? `You owe ${formatUsd(String(owed))}` : `${formatUsd(String(owed - value))} left to pay after this`}
      </p>

      <div className="mt-6">
        <Keypad value={amount} onChange={setAmount} disabled={phase !== "idle" && phase !== "failed"} />
      </div>

      <div className="mt-5 flex justify-between border-t border-[#efefed] pt-4 text-[14px]">
        <span className="text-[var(--color-muted)]">USDC in your wallet</span>
        <span className="tabular-nums">{formatUsd(String(cash))}</span>
      </div>
      {value > cash + 0.005 && (
        <p className="mt-3 text-[14px]">
          <span className="text-[var(--color-danger)]">Not enough USDC yet. </span>
          <button onClick={onAddFunds} className="font-medium text-[var(--color-accent)] underline underline-offset-4">Add USDC</button>
        </p>
      )}
      {error && <p className="mt-3 text-center text-[14px] text-[var(--color-danger)]">{error}</p>}

      <div className="mt-6 flex gap-3">
        {!all && (
          <button onClick={() => setAmount("")} className="rounded-full bg-[#f1f1ef] px-6 py-4 text-[15px] font-medium">All</button>
        )}
        <button disabled={!valid} onClick={() => setPhase("pin")} className="flex-1 rounded-full bg-[var(--color-ink)] py-4 text-[16px] font-medium text-white disabled:opacity-30">
          Pay back {valid ? formatUsd(String(value)) : ""}
        </button>
      </div>
    </div>
  );
}

export function WithdrawPanel({ portfolio, onDone }: { portfolio: Portfolio; onDone: () => void }) {
  const wallet = useDrawWallet();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const deposited = Number(portfolio.depositedUsd);
  const owed = Number(portfolio.debtUsd);

  async function withdraw() {
    if (busy.current || !wallet.address) return;
    busy.current = true;
    setPhase("working");
    setError(null);
    try {
      const plan = await post<{ transaction: string; buildToken: string }>("/api/withdraw", { owner: wallet.address });
      const signed = await wallet.signTransaction(plan.transaction);
      await submitSigned(signed, plan.buildToken, "That didn't go through. Your shares haven't moved.");
      setPhase("done");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("failed");
    } finally {
      busy.current = false;
    }
  }

  if (deposited <= 0) return <p className="py-8 text-center text-[15px] text-[var(--color-muted)]">All your shares are already in your wallet.</p>;

  if (phase === "done") {
    return (
      <div className="py-10 text-center">
        <Glyph className="h-10" />
        <p className="mt-6 text-[30px] font-semibold leading-tight tracking-[-0.03em]">Your shares are back in your wallet.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-muted)]">
        {owed > 0
          ? "Your loan still needs some shares as security. This takes back everything above that, so your card stays as safe as it is now."
          : "You don't owe anything, so every share comes back."}
      </p>
      <div className="mt-6 flex justify-between border-y border-[#efefed] py-4 text-[15px]">
        <span className="text-[var(--color-muted)]">Shares held as security</span>
        <span className="tabular-nums">{formatUsd(String(deposited))}</span>
      </div>
      {error && <p className="mt-4 text-center text-[14px] text-[var(--color-danger)]">{error}</p>}
      <button disabled={phase === "working"} onClick={() => void withdraw()} className="mt-6 w-full rounded-full bg-[var(--color-ink)] py-4 text-[16px] font-medium text-white disabled:opacity-40">
        {phase === "working" ? "Taking them back" : owed > 0 ? "Take back what I can" : "Take back all my shares"}
      </button>
    </div>
  );
}

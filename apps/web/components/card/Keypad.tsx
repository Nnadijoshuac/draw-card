"use client";

import { useEffect } from "react";

// Amount entry like a till: digits fill from the right is wrong for dollars,
// so this appends whole dollars and allows one decimal point with two places.

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"];

export function applyKey(current: string, key: string): string {
  if (key === "del") return current.slice(0, -1);
  if (key === ".") return current.includes(".") ? current : (current || "0") + ".";
  const [, cents] = current.split(".");
  if (cents !== undefined && cents.length >= 2) return current;
  if (current === "0") return key;
  if (current.replace(".", "").length >= 6) return current;
  return current + key;
}

export function Keypad({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  // Typing works too, which matters on a desktop keyboard.
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (/^[0-9.]$/.test(e.key)) onChange(applyKey(value, e.key));
      else if (e.key === "Backspace") onChange(applyKey(value, "del"));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [value, onChange, disabled]);

  return (
    <div className="grid grid-cols-3 gap-1">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          disabled={disabled}
          onClick={() => onChange(applyKey(value, k))}
          className="h-14 rounded-2xl text-[22px] font-medium tabular-nums transition-colors hover:bg-[var(--color-surface)] active:bg-[var(--color-line)] disabled:opacity-40"
          aria-label={k === "del" ? "Delete" : k}
        >
          {k === "del" ? "⌫" : k}
        </button>
      ))}
    </div>
  );
}

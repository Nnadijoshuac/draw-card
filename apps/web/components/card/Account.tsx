"use client";

import { useEffect, useRef, useState } from "react";

// Who's signed in, and the way out, tucked behind one round button.

export function Account({ address, onAdd, onSignOut }: { address: string; onAdd?: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", off);
    return () => window.removeEventListener("mousedown", off);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-full bg-[var(--color-ink)] text-[13px] font-semibold text-white"
      >
        {address.slice(0, 1)}
      </button>
      {open && (
        <div className="pop-in absolute right-0 top-11 w-60 rounded-2xl bg-white p-2 shadow-[0_12px_40px_-12px_rgb(11_13_18/0.25)] ring-1 ring-[var(--color-line)]">
          <p className="px-3 pb-2 pt-2 text-[12px] text-[var(--color-muted)]">Your account</p>
          <p className="truncate px-3 pb-3 font-mono text-[12px]">{address.slice(0, 6)}…{address.slice(-6)}</p>
          {onAdd && (
            <button onClick={() => { setOpen(false); onAdd(); }} className="w-full rounded-xl px-3 py-2.5 text-left text-[14px] hover:bg-[var(--color-surface)]">Add shares or USDC</button>
          )}
          <button onClick={() => void navigator.clipboard.writeText(address).then(() => setOpen(false))} className="w-full rounded-xl px-3 py-2.5 text-left text-[14px] hover:bg-[var(--color-surface)]">Copy address</button>
          <button onClick={onSignOut} className="w-full rounded-xl px-3 py-2.5 text-left text-[14px] hover:bg-[var(--color-surface)]">Sign out</button>
        </div>
      )}
    </div>
  );
}

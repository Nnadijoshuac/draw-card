"use client";

import { useEffect } from "react";

// One surface for every task that interrupts the page: a centred dialog on a
// desktop, a sheet from the bottom on a phone. Escape or the backdrop closes it.

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button aria-label="Close" className="veil absolute inset-0 bg-[rgb(11_13_18/0.35)] backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-label={title}
        className="sheet-up relative max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] bg-white px-6 pb-8 pt-3 sm:max-w-[440px] sm:rounded-[28px] sm:pt-6"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[var(--color-line)] sm:hidden" />
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button onClick={onClose} className="-mr-2 rounded-full px-3 py-1.5 text-[14px] text-[var(--color-muted)] hover:text-[var(--color-ink)]">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

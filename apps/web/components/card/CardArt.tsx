"use client";

import { useCallback, useRef } from "react";

// The card is the product's one hero object. Light on it follows the pointer:
// a small tilt and a pearl sheen that slides with your hand. Nothing else on
// the screen moves on its own.

export function CardArt({
  last4,
  label,
  amount,
  frozen,
  className = "",
}: {
  last4: string | null;
  label: string;
  amount: string;
  frozen?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const move = useCallback((e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
    el.style.setProperty("--ry", `${(x - 0.5) * 14}deg`);
    el.style.setProperty("--rx", `${(0.5 - y) * 10}deg`);
  }, []);

  const leave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "50%");
    el.style.setProperty("--my", "30%");
  }, []);

  return (
    <div
      ref={ref}
      onPointerMove={move}
      onPointerLeave={leave}
      className={`card-art relative aspect-[1.586] w-full overflow-hidden rounded-[22px] text-white select-none ${frozen ? "grayscale-[.7]" : ""} ${className}`}
    >
      <div className="relative flex h-full flex-col justify-between p-[7%]">
        <div className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/draw-white.svg" alt="Draw" className="h-[11%] min-h-5 w-auto" />
          <span className="text-[12px] font-medium tracking-wide opacity-80">{frozen ? "Frozen" : "Virtual"}</span>
        </div>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[12px] opacity-75">{label}</p>
            <p className="text-[clamp(1.5rem,4.2vw,2.25rem)] font-semibold leading-none tracking-tight tabular-nums">{amount}</p>
          </div>
          <div className="text-right">
            <p className="text-[13px] tabular-nums opacity-90">{last4 ? `•••• ${last4}` : "•••• ••••"}</p>
            <p className="mt-1 text-[15px] font-semibold italic tracking-tight">VISA</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Draw's symbol set inside a sentence, the way the brand leaves a trace. */
export function Glyph({ tone = "blue", className = "" }: { tone?: "blue" | "white" | "black"; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/brand/symbol-${tone}.svg`} alt="" aria-hidden className={`inline-block h-[0.82em] w-auto -translate-y-[0.06em] align-baseline ${className}`} />
  );
}

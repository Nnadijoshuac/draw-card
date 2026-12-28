"use client";

import { useId } from "react";

// The card, drawn the way premium cards are made: an almost empty face. The
// Draw mark, a chip, contactless, VISA. No number and no balance on the
// front; those belong in the app. The holder's own drawing, if they made one,
// is etched into the metal.

export type Finish = "blue" | "midnight" | "pearl" | "gold";

export const FINISHES: { id: Finish; name: string; swatch: string }[] = [
  { id: "blue", name: "Draw Blue", swatch: "#2b3bff" },
  { id: "midnight", name: "Midnight", swatch: "#14161f" },
  { id: "pearl", name: "Pearl", swatch: "#efefeb" },
  { id: "gold", name: "Gold", swatch: "#d9b45e" },
];

/** Strokes in a 0–1000 by 0–630 box, the card's own proportions. */
export type Doodle = string[];

const DARK_INK: Finish[] = ["pearl", "gold"];

export function CardFace({
  finish = "blue",
  doodle = [],
  last4,
  frozen,
  className = "",
}: {
  finish?: Finish;
  doodle?: Doodle;
  last4?: string | null;
  frozen?: boolean;
  className?: string;
}) {
  const dark = DARK_INK.includes(finish);
  return (
    <div
      className={`card-face finish-${finish} aspect-[1.586] w-full overflow-hidden rounded-[clamp(14px,4.2%,22px)] ${frozen ? "opacity-60 saturate-50" : ""} ${className}`}
      role="img"
      aria-label={`Draw Visa card${last4 ? ` ending ${last4}` : ""}${frozen ? ", frozen" : ""}`}
    >
      {doodle.length > 0 && (
        <svg viewBox="0 0 1000 630" className="etch absolute inset-0 h-full w-full" aria-hidden>
          {doodle.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="currentColor" strokeOpacity={dark ? 0.55 : 0.42} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      )}

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/brand/draw-${dark ? "black" : "white"}.svg`}
        alt=""
        className={`absolute left-[7%] top-[10%] h-[7%] w-auto ${dark ? "opacity-70" : "opacity-95"}`}
      />

      <Chip className="absolute left-[7%] top-[38%] w-[13%]" />
      <Contactless className="absolute left-[23%] top-[40.5%] w-[4.2%]" />

      {last4 && <span className="absolute bottom-[10%] left-[7%] text-[clamp(10px,2.6vw,14px)] tracking-[0.12em] tabular-nums opacity-80">{last4}</span>}
      <span className="absolute bottom-[8.5%] right-[7%] text-[clamp(16px,4.6vw,26px)] font-bold italic leading-none tracking-[-0.02em]">VISA</span>
    </div>
  );
}

function Chip({ className = "" }: { className?: string }) {
  // Each chip needs its own gradient id: a shared one vanishes when the
  // first card on the page is hidden.
  const id = useId();
  return (
    <svg viewBox="0 0 52 40" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6e3a6" />
          <stop offset="0.5" stopColor="#d6b15c" />
          <stop offset="1" stopColor="#b48a35" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="51" height="39" rx="7" fill={`url(#${id})`} stroke="rgb(0 0 0 / .18)" />
      <g fill="none" stroke="rgb(90 64 20 / .45)" strokeWidth="1.2">
        <path d="M0 14h16v12H0M52 14H36v12h16M16 0v14M36 0v14M16 40V26M36 40V26M16 20h20" />
        <rect x="16" y="9" width="20" height="22" rx="4" />
      </g>
    </svg>
  );
}

function Contactless({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 26" className={className} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".75">
        <path d="M3 9c2 2.6 2 5.4 0 8" />
        <path d="M8 6c3.6 4.3 3.6 9.7 0 14" />
        <path d="M13 3c5 6 5 14 0 20" />
      </g>
    </svg>
  );
}

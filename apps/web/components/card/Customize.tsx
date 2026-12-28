"use client";

import { useCallback, useRef, useState } from "react";
import { CardFace, FINISHES, type Doodle, type Finish } from "./CardFace";

// Every Draw is personal. Pick the metal, then draw on it with a finger or a
// mouse. The drawing is etched into the card's face in the app.

export interface CardStyle {
  finish: Finish;
  doodle: Doodle;
}

export const DEFAULT_STYLE: CardStyle = { finish: "blue", doodle: [] };

export function loadStyle(cardId: string): CardStyle {
  try {
    const raw = localStorage.getItem(`draw-card-style:${cardId}`);
    return raw ? { ...DEFAULT_STYLE, ...(JSON.parse(raw) as CardStyle) } : DEFAULT_STYLE;
  } catch {
    return DEFAULT_STYLE;
  }
}

export function saveStyle(cardId: string, style: CardStyle) {
  localStorage.setItem(`draw-card-style:${cardId}`, JSON.stringify(style));
}

export function Customize({ initial, last4, onSave }: { initial: CardStyle; last4: string | null; onSave: (s: CardStyle) => void }) {
  const [finish, setFinish] = useState<Finish>(initial.finish);
  const [doodle, setDoodle] = useState<Doodle>(initial.doodle);
  const [live, setLive] = useState<string | null>(null);
  const pad = useRef<HTMLDivElement>(null);
  const points = useRef<[number, number][]>([]);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = pad.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 630)];
  };
  const toPath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

  const down = useCallback((e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    points.current = [at(e)];
    setLive(toPath(points.current));
  }, []);
  const move = useCallback((e: React.PointerEvent) => {
    if (!points.current.length) return;
    const [x, y] = at(e);
    const [px, py] = points.current[points.current.length - 1]!;
    if (Math.hypot(x - px, y - py) < 6) return;
    points.current.push([x, y]);
    setLive(toPath(points.current));
  }, []);
  const up = useCallback(() => {
    // Read the stroke now: the updater runs later, after points is cleared.
    const stroke = points.current.length > 1 ? toPath(points.current) : null;
    if (stroke) setDoodle((d) => [...d, stroke].slice(-40));
    points.current = [];
    setLive(null);
  }, []);

  return (
    <div>
      <p className="text-[14px] text-[var(--color-muted)]">Choose the metal, then draw on the card. It's yours.</p>

      <div
        ref={pad}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative mt-5 cursor-crosshair touch-none"
      >
        <CardFace finish={finish} doodle={live ? [...doodle, live] : doodle} last4={last4} />
      </div>

      <div className="mt-5 flex items-center justify-between">
        <div className="flex gap-3" role="radiogroup" aria-label="Finish">
          {FINISHES.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={finish === f.id}
              aria-label={f.name}
              title={f.name}
              onClick={() => setFinish(f.id)}
              className={`h-9 w-9 rounded-full ring-offset-2 transition ${finish === f.id ? "ring-2 ring-[var(--color-ink)]" : "ring-1 ring-[var(--color-line)]"}`}
              style={{ background: f.swatch }}
            />
          ))}
        </div>
        <div className="flex gap-1 text-[14px]">
          <button disabled={!doodle.length} onClick={() => setDoodle((d) => d.slice(0, -1))} className="rounded-full px-3 py-1.5 text-[var(--color-muted)] hover:text-[var(--color-ink)] disabled:opacity-40">Undo</button>
          <button disabled={!doodle.length} onClick={() => setDoodle([])} className="rounded-full px-3 py-1.5 text-[var(--color-muted)] hover:text-[var(--color-ink)] disabled:opacity-40">Clear</button>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-[var(--color-muted)]">{FINISHES.find((f) => f.id === finish)?.name}</p>

      <button onClick={() => onSave({ finish, doodle })} className="mt-6 w-full rounded-full bg-[var(--color-ink)] py-4 text-[16px] font-medium text-white">
        Save my card
      </button>
    </div>
  );
}

/** Draw's "d", set inside a sentence: the brand's mark leaving a trace. */
export function Glyph({ tone = "blue", className = "" }: { tone?: "blue" | "white" | "black"; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/brand/symbol-${tone}.svg`} alt="" aria-hidden className={`inline-block h-[0.8em] w-auto -translate-y-[0.04em] align-baseline ${className}`} />
  );
}

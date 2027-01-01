import type { Metadata } from "next";
import { Providers } from "@/app/providers";

export const metadata: Metadata = {
  title: "Draw Card",
  description: "A virtual card you load from your shares, without selling them.",
};

// Said once, at the top of every screen, so nobody mistakes the test copy for
// real money. The wording matches the README's boundary table.
function TestCopyLine() {
  if (process.env.NEXT_PUBLIC_DRAW_TEST_COPY !== "true") return null;
  return (
    <p className="bg-[var(--color-ink)] px-5 py-2 text-center text-[13px] leading-snug text-white/85">
      Test copy. It runs on a copy of Solana mainnet with Vibed test cards, and you get free test shares. No real money moves.
    </p>
  );
}

export default function CardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <TestCopyLine />
      {children}
    </Providers>
  );
}

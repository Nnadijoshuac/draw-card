import type { Metadata } from "next";
import { Providers } from "@/app/providers";

export const metadata: Metadata = {
  title: "Draw Card",
  description: "A Visa card you load from your shares, without selling them.",
};

export default function CardLayout({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>;
}

"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

// Where shares and dollars come in. Draw Card holds nothing for you: this is
// your own Solana address, the one your email login made.

export function AddFunds({ address, shareSymbol }: { address: string; shareSymbol: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void QRCode.toDataURL(address, { margin: 0, width: 440, color: { dark: "#0b0d12", light: "#ffffff" } }).then(setQr);
  }, [address]);

  async function copy() {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div>
      <p className="text-[14px] text-[var(--color-muted)]">
        Send {shareSymbol} to load your card, or USDC to pay back what you've borrowed. Use the Solana network only.
      </p>
      <div className="mx-auto mt-6 w-[220px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr ? <img src={qr} alt="QR code of your Solana address" className="h-[220px] w-[220px]" /> : <div className="h-[220px] w-[220px] rounded-2xl bg-[#f1f1ef]" />}
      </div>
      <p className="mt-6 break-all text-center font-mono text-[13px] leading-relaxed">{address}</p>
      <button onClick={() => void copy()} className="mt-6 w-full rounded-full bg-[var(--color-ink)] py-4 text-[16px] font-medium text-white">
        {copied ? "Copied" : "Copy address"}
      </button>
      <dl className="mt-6 divide-y divide-[#efefed] text-[14px]">
        <div className="flex justify-between py-3"><dt className="text-[var(--color-muted)]">Shares</dt><dd>{shareSymbol}, on Solana</dd></div>
        <div className="flex justify-between py-3"><dt className="text-[var(--color-muted)]">Dollars</dt><dd>USDC, on Solana</dd></div>
      </dl>
    </div>
  );
}

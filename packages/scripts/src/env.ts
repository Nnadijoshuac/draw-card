import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Reads the repo's .env.local without a dependency. Values already in the
// environment win.
export function loadEnv(): void {
  const file = resolve(import.meta.dirname, "../../../.env.local");
  let text = "";
  try { text = readFileSync(file, "utf8"); } catch { return; }
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
}

import { address, type Address } from "@solana/kit";
import { SURFNET_RPC_URL, USDC_MINT } from "@draw/core";

// The fork scripts copied from Draw read their settings through this object.
loadEnv();

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env.local and fill it in.`);
  return value;
}

export const env = {
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL ?? SURFNET_RPC_URL,
  get collateralMint(): Address {
    return address(required("NEXT_PUBLIC_XSTOCK_MINT"));
  },
  get debtMint(): Address {
    const configured = process.env.NEXT_PUBLIC_USDC_MINT;
    return configured ? address(configured) : USDC_MINT;
  },
  get lookupTables(): Address[] {
    const configured = process.env.DRAW_LOOKUP_TABLE;
    return configured ? [address(configured)] : [];
  },
};

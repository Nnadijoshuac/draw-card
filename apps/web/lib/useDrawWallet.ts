"use client";

import { usePrivy, useSolanaWallets } from "@privy-io/react-auth";
import { useSignMessage } from "@privy-io/react-auth/solana";
import { VersionedTransaction } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface DrawWallet {
  /** False until Privy has hydrated. Gate every render on this. */
  ready: boolean;
  authenticated: boolean;
  /** The user's Solana address, once they have one. */
  address: string | null;
  /** Set when we could not provision a wallet at all. */
  walletError: string | null;
  login: () => void;
  logout: () => Promise<void>;
  /** Sign a base64 wire transaction. The backend co-signs and submits. */
  signTransaction: (wireTransaction: string) => Promise<string>;
  /**
   * The header card routes ask for. Signed once with the wallet and kept for
   * the tab's session (55 minutes, under the server's one hour), so the user
   * signs in once, not on every request.
   */
  cardAuth: () => Promise<string>;
}

const AUTH_TTL_SECONDS = 55 * 60;
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function toBase58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

export function useDrawWallet(): DrawWallet {
  const { ready, authenticated, login, logout } = usePrivy();
  const { ready: walletsReady, wallets, createWallet } = useSolanaWallets();
  const [walletError, setWalletError] = useState<string | null>(null);
  const attempted = useRef(false);

  const wallet = wallets[0];
  const { signMessage } = useSignMessage();

  // Kept in refs so cardAuth never changes identity. Anything that depends on
  // it (the card client, effects that fetch) would otherwise rerun on every
  // render and ask the wallet to sign again and again.
  const latest = useRef({ wallet, signMessage });
  latest.current = { wallet, signMessage };
  const inFlight = useRef<Promise<string> | null>(null);

  const cardAuth = useCallback(async (): Promise<string> => {
    const { wallet: w, signMessage: sign } = latest.current;
    if (!w) throw new Error("No wallet available to sign");
    const key = `draw-card-auth:${w.address}`;
    const now = Math.floor(Date.now() / 1000);
    const cached = sessionStorage.getItem(key);
    if (cached) {
      const { issuedAt } = JSON.parse(atob(cached)) as { issuedAt: number };
      if (now - issuedAt < AUTH_TTL_SECONDS) return cached;
    }
    // Several requests at once share one signature prompt.
    if (inFlight.current) return inFlight.current;
    inFlight.current = (async () => {
      // Must match signInMessage in lib/walletAuth.ts exactly.
      const message = `Sign in to Draw Card\nWallet: ${w.address}\nIssued: ${now}`;
      const signature = await sign({
        message: new TextEncoder().encode(message),
        options: { address: w.address, uiOptions: { title: "Sign in to Draw Card" } },
      });
      const header = btoa(JSON.stringify({ owner: w.address, issuedAt: now, signature: toBase58(signature) }));
      sessionStorage.setItem(key, header);
      return header;
    })().finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }, []);

  // A user who signed up before Solana was configured has an account but no
  // Solana wallet, and createOnLogin will not backfill one. Provision it here
  // so they are not left staring at an empty portfolio.
  useEffect(() => {
    if (!ready || !walletsReady || !authenticated) return;
    if (wallet || attempted.current) return;

    attempted.current = true;
    createWallet().catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      // Thrown when one already exists, which is not a problem.
      if (message.toLowerCase().includes("already")) return;
      setWalletError(message);
    });
  }, [ready, walletsReady, authenticated, wallet, createWallet]);

  return useMemo(
    () => ({
      ready: ready && walletsReady,
      authenticated,
      address: wallet?.address ?? null,
      walletError,
      login,
      logout,

      async signTransaction(wireTransaction: string) {
        if (!wallet) throw new Error("No wallet available to sign");

        // Privy speaks web3.js v1 objects while the rest of Draw is on
        // @solana/kit, so this is the one place the two meet.
        const tx = VersionedTransaction.deserialize(
          Uint8Array.from(atob(wireTransaction), (c) => c.charCodeAt(0)),
        );

        // Sign only. Draw's fee payer adds its signature server side and
        // submits, which is what keeps the user free of SOL entirely.
        const signed = await wallet.signTransaction(tx);

        return btoa(String.fromCharCode(...signed.serialize()));
      },

      cardAuth,
    }),
    [ready, walletsReady, authenticated, wallet, walletError, login, logout, cardAuth],
  );
}

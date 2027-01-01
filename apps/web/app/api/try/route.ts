import { NextResponse, type NextRequest } from "next/server";
import { address } from "@solana/kit";
import { z } from "zod";
import { getPortfolio, getTokenProgram } from "@draw/core";
import { chain } from "@/lib/chain";
import { publicEnv } from "@/lib/env";
import { handleApiError, jsonError } from "@/lib/api";
import { isTestCopy } from "@/lib/testCopy";

export const dynamic = "force-dynamic";

// Five shares is several hundred dollars of Nvidia: enough for a few loads,
// and small enough that the "how far can it fall" numbers look like a real
// person's, not a whale's. xStocks use 8 decimals.
const TEST_SHARES = 500_000_000n;
// A little USDC so paying back can be tried too. The loan itself went to the card.
const TEST_USDC = 100_000_000n;

const Body = z.object({ owner: z.string().min(32).max(44) });

/**
 * POST /api/try
 *
 * The test copy's faucet. A new visitor gets test Nvidia shares so they can
 * load a card without owning any. Only runs on the local fork (see
 * lib/testCopy.ts); everywhere else it doesn't exist.
 *
 * It only tops up an empty account. Someone who already holds shares, or owes
 * anything, is left alone, so it can't be used to wipe out a loan.
 */
export async function POST(request: NextRequest) {
  if (!isTestCopy()) return jsonError(404, "not_found", "Not found.");
  try {
    const parsed = Body.safeParse(await request.json());
    if (!parsed.success) return jsonError(400, "bad_owner", "An owner address is required.");
    let owner;
    try {
      owner = address(parsed.data.owner);
    } catch {
      return jsonError(400, "bad_owner", "That isn't a Solana address.");
    }
    const { rpc } = chain();

    const before = await getPortfolio({
      rpc,
      owner,
      collateralMint: publicEnv.collateralMint,
      debtMint: publicEnv.debtMint,
    });
    const empty = Number(before.totalValueUsd) === 0 && Number(before.debtUsd) === 0;
    if (!empty) return NextResponse.json({ funded: false });

    for (const [mint, amount] of [
      [publicEnv.collateralMint, TEST_SHARES],
      [publicEnv.debtMint, TEST_USDC],
    ] as const) {
      const tokenProgram = await getTokenProgram(rpc, mint);
      const res = await fetch(publicEnv.rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "surfnet_setTokenAccount",
          params: [owner, mint, { amount: Number(amount) }, tokenProgram],
        }),
      });
      const body = (await res.json()) as { error?: { message: string } };
      if (body.error) throw new Error(`surfnet_setTokenAccount: ${body.error.message}`);
    }

    return NextResponse.json({ funded: true, shares: "5", usdc: "100" });
  } catch (error) {
    return handleApiError(error);
  }
}

import { SURFNET_RPC_URL } from "@draw/core";

/**
 * The public test copy: the app served from a machine that also runs a
 * surfpool fork of mainnet, so anyone can try a load without owning shares.
 *
 * Two things must both be true. The flag alone isn't enough, because a
 * mainnet deploy with DRAW_TEST_COPY left on would hand out an open door and
 * a faucet. So the chain must also be the local fork, where the faucet's
 * cheatcodes only exist and nothing on it is worth anything.
 */
export function isTestCopy(): boolean {
  if (process.env.DRAW_TEST_COPY !== "true") return false;
  const rpc = process.env.NEXT_PUBLIC_RPC_URL ?? SURFNET_RPC_URL;
  return /^http:\/\/(127\.0\.0\.1|localhost):8899\/?$/.test(rpc);
}

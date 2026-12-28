import { generateKeyPairSync } from "node:crypto";
import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
import { getBase58Decoder } from "@solana/kit";

/**
 * Make the fork's fee payer and write it into .env.local.
 *
 * Unlike Draw's version this never prints the secret, so it can't end up in a
 * terminal log or a chat. The key only ever holds fork SOL from a cheatcode.
 * It must never be reused on mainnet.
 *
 *   pnpm keygen
 */

const ENV_FILE = resolve(import.meta.dirname, "../../../.env.local");

function setLine(text: string, key: string, value: string): string {
  const pattern = new RegExp(`^${key}=.*$`, "m");
  const line = `${key}=${value}`;
  return pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\n?$/, "\n")}${line}\n`;
}

const current = readFileSync(ENV_FILE, "utf8");
if (/^FEE_PAYER_SECRET_KEY=.+$/m.test(current) && !process.argv.includes("--force")) {
  console.log("A fee payer is already in .env.local. Pass --force to replace it.");
  process.exit(0);
}

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
// Node hands back DER. Solana wants the 32-byte seed then the 32-byte public key.
const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(16);
const pub = publicKey.export({ format: "der", type: "spki" }).subarray(12);
const base58 = getBase58Decoder();
const addr = base58.decode(pub);

let next = setLine(current, "FEE_PAYER_SECRET_KEY", base58.decode(Buffer.concat([seed, pub])));
next = setLine(next, "FEE_PAYER_ADDRESS", addr);
writeFileSync(ENV_FILE, next, "utf8");
chmodSync(ENV_FILE, 0o600);
console.log(`fee payer ${addr} written to .env.local`);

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

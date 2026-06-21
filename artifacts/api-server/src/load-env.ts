// Dev-only .env loader (no dependency). Loads artifacts/api-server/.env (gitignored)
// so the Musixmatch/Cyanite keys are present without relying on Replit Secret
// injection into the dev process. Existing env vars are NEVER overwritten, so a
// production deploy (no .env file; keys come from injected Secrets) is unaffected.
//
// Imported first in index.ts so it runs before anything reads process.env.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

try {
  const envPath = resolve(dirname(fileURLToPath(import.meta.url)), "../.env");
  for (const raw of readFileSync(envPath, "utf8").split("\n")) {
    const m = raw.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
} catch {
  // No .env (e.g. production) — fall back to the process environment as-is.
}

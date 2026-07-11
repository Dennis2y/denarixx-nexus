import path from "node:path";
import type { Config } from "drizzle-kit";

// drizzle-kit runs standalone (outside the app's own env loader), so it
// loads the repo-root .env directly via Node's built-in loader. Resolved
// from cwd (this script is always run from packages/database, per its own
// package.json script). Safe to skip if the file doesn't exist (e.g. CI,
// where DATABASE_URL is already set in the real environment).
try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // no .env present - fall through to whatever is already in process.env
}

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env at the repo root before running drizzle-kit."
  );
}

export default {
  dialect: "postgresql",
  // Points at the *compiled* schema (run `pnpm build` first), not the raw
  // TS source: drizzle-kit's own CJS module loader does not resolve the
  // ".js"-suffixed relative import specifiers our source uses (those are
  // required for correct Node ESM resolution once compiled - see
  // tsconfig.base.json). The compiled dist/schema/*.js files are real .js
  // files, so this sidesteps the loader mismatch without weakening our
  // actual runtime module resolution.
  schema: "./dist/schema/index.js",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL
  }
} satisfies Config;

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema/index.js";
import type { NexusDb } from "./types.js";

const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../drizzle"
);

/**
 * Test-only database: PGlite is a real Postgres engine compiled to WASM, run
 * fully in-process with no Docker/root/network dependency - exactly what
 * this sandbox needed, and a reasonable substitute for any CI environment
 * without a provisioned Postgres. It runs the *same* migration files as
 * production (see ../drizzle), so a passing test here means the schema and
 * queries are genuinely compatible with real Postgres, not just "some
 * in-memory approximation of it."
 *
 * This module is never imported by production code - only by test files in
 * this package and in @denarixx/operational-memory / nexus-api.
 */
export async function createTestDatabase(): Promise<{
  db: NexusDb;
  close: () => Promise<void>;
}> {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as NexusDb;
  await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder });
  return {
    db,
    close: () => client.close()
  };
}

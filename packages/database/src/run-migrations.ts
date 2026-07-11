import { migrate } from "drizzle-orm/postgres-js/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "@denarixx/config";
import { createDatabaseClient } from "./client.js";

const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../drizzle"
);

async function main() {
  const env = loadEnv();
  const { db, queryClient } = createDatabaseClient(env.DATABASE_URL);
  // eslint-disable-next-line no-console
  console.log(`[nexus] applying migrations from ${migrationsFolder} ...`);
  await migrate(db, { migrationsFolder });
  // eslint-disable-next-line no-console
  console.log("[nexus] migrations applied successfully");
  await queryClient.end();
}

main().catch((err) => {
  console.error("[nexus] migration failed:", err);
  process.exit(1);
});

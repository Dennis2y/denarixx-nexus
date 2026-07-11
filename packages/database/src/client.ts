import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema/index.js";

export type NexusSchema = typeof schema;

/**
 * Production/dev database client - a real Postgres connection via
 * postgres.js. This is the only place in the platform that opens a raw
 * connection pool; everything else talks to `NexusDb` as an abstraction.
 */
export function createDatabaseClient(databaseUrl: string) {
  const queryClient = postgres(databaseUrl, { max: 10 });
  const db = drizzle(queryClient, { schema });
  return { db, queryClient };
}

export type NexusDatabaseClient = ReturnType<typeof createDatabaseClient>;

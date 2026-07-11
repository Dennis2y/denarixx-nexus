import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { NexusSchema } from "./client.js";

/**
 * Driver-agnostic database handle. Both the production client
 * (drizzle-orm/postgres-js, see client.ts) and the test client
 * (drizzle-orm/pglite, see testing.ts) satisfy this shape, so
 * @denarixx/operational-memory can accept either without depending on a
 * specific driver package.
 */
export type NexusDb = PgDatabase<PgQueryResultHKT, NexusSchema>;

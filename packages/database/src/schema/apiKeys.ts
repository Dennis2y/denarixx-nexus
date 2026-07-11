import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";

/**
 * Development API-key mechanism. Only `keyHash` (SHA-256 of the raw key) is
 * ever stored - the plaintext key is shown to the operator exactly once, at
 * creation time, and never persisted. `keyPrefix` is a short, non-secret
 * slice of the plaintext key kept for display/identification purposes only
 * (e.g. "nx_dev_ab12") so an operator can recognize a key in a list without
 * it being useful for authentication on its own.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull().unique(),
    keyPrefix: text("key_prefix").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true })
  },
  (table) => [index("api_keys_tenant_id_idx").on(table.tenantId)]
);

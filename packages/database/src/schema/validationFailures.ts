import { pgTable, uuid, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { apiKeys } from "./apiKeys.js";

/**
 * Malformed submissions never reach `events` - they land here instead, with
 * the raw payload and the full Zod issue list preserved for audit/debugging.
 * `tenantId`/`apiKeyId` are nullable because a malformed request might fail
 * before tenancy can even be determined (e.g. an unparseable JSON body).
 */
export const validationFailures = pgTable(
  "validation_failures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    apiKeyId: uuid("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
    rawPayload: jsonb("raw_payload").notNull(),
    issues: jsonb("issues").notNull(),
    requestId: text("request_id"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("validation_failures_tenant_id_idx").on(table.tenantId),
    index("validation_failures_received_at_idx").on(table.receivedAt)
  ]
);

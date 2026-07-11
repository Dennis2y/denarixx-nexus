import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";

/**
 * A correlation group is a deterministic, infrastructure-level grouping of
 * events that share at least one correlation key (systemId, entityId,
 * deviceId, sessionId, traceId, requestId, or correlationId) within a time
 * window - see @denarixx/incident-intelligence. It carries no
 * interpretation (no "probable cause", no severity verdict) - that is a
 * later, explicitly out-of-scope concern.
 *
 * `status` is derived purely from recency ("active" if a member event
 * arrived within the correlation window of now, "closed" otherwise) - it is
 * recomputed on read, not an independent state machine.
 */
export const correlationGroups = pgTable(
  "correlation_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    firstEventAt: timestamp("first_event_at", { withTimezone: true }).notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull(),
    eventCount: integer("event_count").notNull().default(0),
    matchedKeys: text("matched_keys").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("correlation_groups_tenant_id_idx").on(table.tenantId),
    index("correlation_groups_last_activity_at_idx").on(table.lastActivityAt)
  ]
);

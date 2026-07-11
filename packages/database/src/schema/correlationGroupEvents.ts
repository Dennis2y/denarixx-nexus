import { pgTable, uuid, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { correlationGroups } from "./correlationGroups.js";
import { events } from "./events.js";
import { tenants } from "./tenants.js";

/**
 * The graph edge between a correlation group and its member events - this
 * join table *is* the persisted "event graph" reference the Correlation
 * Engine builds. `matchedOn` records which key(s) caused this specific
 * event to join the group, for transparency/debugging (not for display as
 * an AI "reason").
 */
export const correlationGroupEvents = pgTable(
  "correlation_group_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    correlationGroupId: uuid("correlation_group_id")
      .notNull()
      .references(() => correlationGroups.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    matchedOn: text("matched_on").array().notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("correlation_group_events_group_id_event_id_key").on(table.correlationGroupId, table.eventId),
    index("correlation_group_events_group_id_idx").on(table.correlationGroupId),
    index("correlation_group_events_event_id_idx").on(table.eventId),
    index("correlation_group_events_tenant_id_idx").on(table.tenantId)
  ]
);

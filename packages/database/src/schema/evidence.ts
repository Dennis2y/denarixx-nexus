import { pgTable, uuid, text, timestamp, jsonb, real, index } from "drizzle-orm/pg-core";
import { events } from "./events.js";
import { tenants } from "./tenants.js";
import { nexusEvidenceTypeEnum } from "./enums.js";

/**
 * `tenantId` is denormalized onto evidence (rather than requiring a join
 * through `events` for every isolation check) so tenant-scoped evidence
 * queries stay a single indexed lookup.
 *
 * `id` is a server-generated uuid (this table's real primary key).
 * `evidenceId` is the producer-supplied identifier from the NexusEvidence
 * contract (e.g. "ev-1") - an arbitrary string, not necessarily a UUID, and
 * only meaningful scoped to its parent event, so it is not a PK/unique
 * constraint here, just a stored, indexed reference back to the wire
 * contract's own id.
 */
export const evidence = pgTable(
  "evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    evidenceId: text("evidence_id").notNull(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: nexusEvidenceTypeEnum("type").notNull(),
    source: text("source").notNull(),
    summary: text("summary").notNull(),
    value: jsonb("value"),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    reliabilityScore: real("reliability_score").notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("evidence_event_id_idx").on(table.eventId),
    index("evidence_tenant_id_idx").on(table.tenantId)
  ]
);

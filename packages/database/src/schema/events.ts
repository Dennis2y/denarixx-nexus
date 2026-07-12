import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { systems } from "./systems.js";
import { nexusSeverityEnum } from "./enums.js";

/**
 * `eventId` is the producer-supplied UUID from the NexusEvent contract; the
 * unique (tenantId, eventId) index is the database-level guarantee behind
 * idempotent ingestion - a duplicate submission is detected here, not
 * reconstructed from application logic.
 *
 * `systemId` (the raw string from the wire contract) is kept as its own
 * indexed column, separate from `systemRecordId` (the FK to the `systems`
 * registry), so filtering by systemId never requires a join.
 *
 * `parentEventId` intentionally is NOT a foreign key to this table's own
 * `id`: it holds the *producer's* eventId of a related event (per the
 * NexusEvent contract), which may arrive out of order or after this event,
 * or may never arrive at all. Resolving/validating that linkage is
 * Incident Intelligence's job, not a DB constraint here.
 *
 * `entityId`/`deviceId`/`sessionId`/`traceId`/`requestId` (Phase 3) are
 * optional correlation-hint columns the Correlation Engine
 * (@denarixx/incident-intelligence) matches candidate events on, alongside
 * systemId/correlationId. All nullable and indexed.
 *
 * Every field the API needs to filter/sort by is a real column - `payload`
 * stays JSONB for the genuinely free-form, edition-specific detail only.
 */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    systemRecordId: uuid("system_record_id")
      .notNull()
      .references(() => systems.id, { onDelete: "restrict" }),
    eventId: uuid("event_id").notNull(),
    systemId: text("system_id").notNull(),
    source: text("source").notNull(),
    edition: text("edition").notNull(),
    eventType: text("event_type").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    severity: nexusSeverityEnum("severity").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    payload: jsonb("payload").notNull().default({}),
    correlationId: text("correlation_id"),
    parentEventId: text("parent_event_id"),
    entityId: text("entity_id"),
    deviceId: text("device_id"),
    sessionId: text("session_id"),
    traceId: text("trace_id"),
    requestId: text("request_id"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    idempotencyKey: text("idempotency_key"),
    /**
     * Phase 4: set once the Risk Intelligence background worker
     * (apps/nexus-worker) has evaluated this event (or explicitly decided
     * no rule applied to it) - `NULL` is the worker's queue: "not yet
     * evaluated". Never set by the synchronous ingestion path itself, so
     * ingestion latency is unaffected by risk evaluation.
     */
    riskEvaluatedAt: timestamp("risk_evaluated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("events_tenant_id_event_id_key").on(table.tenantId, table.eventId),
    index("events_tenant_id_idx").on(table.tenantId),
    index("events_system_id_idx").on(table.systemId),
    index("events_occurred_at_idx").on(table.occurredAt),
    index("events_severity_idx").on(table.severity),
    index("events_source_idx").on(table.source),
    index("events_event_type_idx").on(table.eventType),
    index("events_correlation_id_idx").on(table.correlationId),
    index("events_entity_id_idx").on(table.entityId),
    index("events_device_id_idx").on(table.deviceId),
    index("events_session_id_idx").on(table.sessionId),
    index("events_trace_id_idx").on(table.traceId),
    index("events_request_id_idx").on(table.requestId),
    index("events_risk_evaluated_at_idx").on(table.riskEvaluatedAt)
  ]
);

import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { toStoredEvent, toEventRecord } from "./mappers.js";
import type { EventListResult, EventRecord, ListEventsParams, StoredEvent } from "./types.js";

/**
 * Retrieves one event with its evidence, strictly scoped to the calling
 * tenant. A correct-looking eventId from a *different* tenant returns null
 * (indistinguishable from "does not exist") - this is the tenant-isolation
 * guarantee applied at the read path.
 */
export async function getEventById(
  db: NexusDb,
  tenant: TenantContext,
  eventId: string
): Promise<StoredEvent | null> {
  const [row] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.tenantId, tenant.tenantId), eq(schema.events.eventId, eventId)))
    .limit(1);

  if (!row) return null;

  const evidenceRows = await db.select().from(schema.evidence).where(eq(schema.evidence.eventId, row.id));
  return toStoredEvent(row, evidenceRows);
}

/** Same lookup as getEventById, but also returns the internal database id - for callers (e.g. incident-intelligence) that need it to join against other tables. */
export async function getEventRecordById(
  db: NexusDb,
  tenant: TenantContext,
  eventId: string
): Promise<EventRecord | null> {
  const [row] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.tenantId, tenant.tenantId), eq(schema.events.eventId, eventId)))
    .limit(1);

  if (!row) return null;

  const evidenceRows = await db.select().from(schema.evidence).where(eq(schema.evidence.eventId, row.id));
  return toEventRecord(row, evidenceRows);
}

/**
 * Filtered, paginated event listing, always scoped to the calling tenant.
 * Every filter maps to a real indexed column (see database schema) - none
 * of this requires scanning or filtering inside JSONB. `correlationGroupId`
 * filters via the correlation_group_events join table (Phase 3) rather
 * than a denormalized column, since one event can belong to at most one
 * group in this design but the relationship is still modeled as a join.
 */
export async function listEvents(db: NexusDb, tenant: TenantContext, params: ListEventsParams): Promise<EventListResult> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));

  const conditions = [eq(schema.events.tenantId, tenant.tenantId)];
  if (params.systemId) conditions.push(eq(schema.events.systemId, params.systemId));
  if (params.severity) conditions.push(eq(schema.events.severity, params.severity));
  if (params.source) conditions.push(eq(schema.events.source, params.source));
  if (params.eventType) conditions.push(eq(schema.events.eventType, params.eventType));
  if (params.correlationId) conditions.push(eq(schema.events.correlationId, params.correlationId));
  if (params.entityId) conditions.push(eq(schema.events.entityId, params.entityId));
  if (params.occurredFrom) conditions.push(gte(schema.events.occurredAt, new Date(params.occurredFrom)));
  if (params.occurredTo) conditions.push(lte(schema.events.occurredAt, new Date(params.occurredTo)));
  if (params.correlationGroupId) {
    conditions.push(
      inArray(
        schema.events.id,
        db
          .select({ id: schema.correlationGroupEvents.eventId })
          .from(schema.correlationGroupEvents)
          .where(eq(schema.correlationGroupEvents.correlationGroupId, params.correlationGroupId))
      )
    );
  }

  const where = and(...conditions);

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.events).where(where);
  const count = countRows[0]?.count ?? 0;

  const rows = await db
    .select()
    .from(schema.events)
    .where(where)
    .orderBy(desc(schema.events.occurredAt), asc(schema.events.eventId))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const eventIds = rows.map((row) => row.id);
  const evidenceRows = eventIds.length
    ? await db.select().from(schema.evidence).where(inArray(schema.evidence.eventId, eventIds))
    : [];

  const items = rows.map((row) => toStoredEvent(row, evidenceRows));

  return {
    items,
    pagination: {
      page,
      pageSize,
      totalItems: count,
      totalPages: Math.max(1, Math.ceil(count / pageSize))
    }
  };
}

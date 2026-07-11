import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { toStoredEvent } from "./mappers.js";
import type { TimelineParams, TimelineResult } from "./types.js";

const DEFAULT_WINDOW_MINUTES = 60;

/**
 * Ordered, paginated event timeline. Always tenant-scoped, and restricted
 * to either an explicit set of internal event ids (e.g. a correlation
 * group's members) or a systemId - exactly one of the two must be given.
 *
 * - `around`: events within +/- windowMinutes of the timestamp, ascending.
 * - `before`: the `pageSize` events immediately preceding the timestamp,
 *   returned in ascending order (closest-first is what "page 1" means,
 *   not "earliest first").
 * - `after`: the `pageSize` events immediately following the timestamp,
 *   ascending.
 * - none of the above: the whole restricted set, ascending, paginated
 *   normally.
 */
export async function getEventTimeline(
  db: NexusDb,
  tenant: TenantContext,
  params: TimelineParams
): Promise<TimelineResult> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));
  const windowMinutes = params.windowMinutes ?? DEFAULT_WINDOW_MINUTES;

  const scope = [eq(schema.events.tenantId, tenant.tenantId)];
  if (params.eventIds && params.eventIds.length > 0) {
    scope.push(inArray(schema.events.id, params.eventIds));
  } else if (params.systemId) {
    scope.push(eq(schema.events.systemId, params.systemId));
  } else {
    return { items: [], pagination: { page, pageSize, totalItems: 0, totalPages: 1 } };
  }

  let rows: (typeof schema.events.$inferSelect)[];
  let totalItems: number;

  if (params.around) {
    const target = new Date(params.around);
    const windowMs = windowMinutes * 60_000;
    const conditions = [
      ...scope,
      gte(schema.events.occurredAt, new Date(target.getTime() - windowMs)),
      lte(schema.events.occurredAt, new Date(target.getTime() + windowMs))
    ];
    const where = and(...conditions);
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.events).where(where);
    totalItems = countRows[0]?.count ?? 0;
    rows = await db
      .select()
      .from(schema.events)
      .where(where)
      .orderBy(asc(schema.events.occurredAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
  } else if (params.before) {
    const where = and(...scope, lte(schema.events.occurredAt, new Date(params.before)));
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.events).where(where);
    totalItems = countRows[0]?.count ?? 0;
    const desc_rows = await db
      .select()
      .from(schema.events)
      .where(where)
      .orderBy(desc(schema.events.occurredAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    rows = desc_rows.reverse();
  } else if (params.after) {
    const where = and(...scope, gte(schema.events.occurredAt, new Date(params.after)));
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.events).where(where);
    totalItems = countRows[0]?.count ?? 0;
    rows = await db
      .select()
      .from(schema.events)
      .where(where)
      .orderBy(asc(schema.events.occurredAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
  } else {
    const where = and(...scope);
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.events).where(where);
    totalItems = countRows[0]?.count ?? 0;
    rows = await db
      .select()
      .from(schema.events)
      .where(where)
      .orderBy(asc(schema.events.occurredAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
  }

  const eventDbIds = rows.map((row) => row.id);
  const evidenceRows = eventDbIds.length
    ? await db.select().from(schema.evidence).where(inArray(schema.evidence.eventId, eventDbIds))
    : [];

  return {
    items: rows.map((row) => toStoredEvent(row, evidenceRows)),
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize))
    }
  };
}

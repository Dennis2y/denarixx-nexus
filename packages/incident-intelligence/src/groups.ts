import { and, desc, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { PaginatedResult, PaginationParams } from "@denarixx/shared-types";
import { getEventTimeline, type StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary } from "./types.js";

const DEFAULT_ACTIVE_THRESHOLD_MINUTES = 30;

function toSummary(row: typeof schema.correlationGroups.$inferSelect, now: Date, activeThresholdMinutes: number): CorrelationGroupSummary {
  const isActive = now.getTime() - row.lastActivityAt.getTime() <= activeThresholdMinutes * 60_000;
  return {
    id: row.id,
    tenantId: row.tenantId,
    firstEventAt: row.firstEventAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    eventCount: row.eventCount,
    matchedKeys: row.matchedKeys,
    status: isActive ? "active" : "closed",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export interface ListCorrelationGroupsParams extends PaginationParams {
  status?: "active" | "closed";
  activeThresholdMinutes?: number;
}

export async function listCorrelationGroups(
  db: NexusDb,
  tenant: TenantContext,
  params: ListCorrelationGroupsParams
): Promise<PaginatedResult<CorrelationGroupSummary>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));
  const activeThresholdMinutes = params.activeThresholdMinutes ?? DEFAULT_ACTIVE_THRESHOLD_MINUTES;
  const now = new Date();

  const where = and(eq(schema.correlationGroups.tenantId, tenant.tenantId));

  const rows = await db
    .select()
    .from(schema.correlationGroups)
    .where(where)
    .orderBy(desc(schema.correlationGroups.lastActivityAt));

  let summaries = rows.map((row) => toSummary(row, now, activeThresholdMinutes));
  if (params.status) {
    summaries = summaries.filter((s) => s.status === params.status);
  }

  const totalItems = summaries.length;
  const pageItems = summaries.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  return {
    items: pageItems,
    pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) }
  };
}

export interface CorrelationGroupDetail {
  group: CorrelationGroupSummary;
  events: StoredEvent[];
}

/** The group plus its member events, ordered chronologically - this *is* the group's timeline. */
export async function getCorrelationGroup(
  db: NexusDb,
  tenant: TenantContext,
  groupId: string,
  options: { activeThresholdMinutes?: number } = {}
): Promise<CorrelationGroupDetail | null> {
  const [row] = await db
    .select()
    .from(schema.correlationGroups)
    .where(and(eq(schema.correlationGroups.id, groupId), eq(schema.correlationGroups.tenantId, tenant.tenantId)));

  if (!row) return null;

  const memberships = await db
    .select({ eventId: schema.correlationGroupEvents.eventId })
    .from(schema.correlationGroupEvents)
    .where(eq(schema.correlationGroupEvents.correlationGroupId, groupId));

  const eventIds = memberships.map((m) => m.eventId);
  const timeline = await getEventTimeline(db, tenant, {
    eventIds,
    page: 1,
    pageSize: Math.max(1, eventIds.length)
  });

  return {
    group: toSummary(row, new Date(), options.activeThresholdMinutes ?? DEFAULT_ACTIVE_THRESHOLD_MINUTES),
    events: timeline.items
  };
}

/** Which correlation group (if any) an event belongs to, given its internal id. */
export async function getGroupIdForEvent(db: NexusDb, internalEventId: string): Promise<string | null> {
  const [row] = await db
    .select({ correlationGroupId: schema.correlationGroupEvents.correlationGroupId })
    .from(schema.correlationGroupEvents)
    .where(eq(schema.correlationGroupEvents.eventId, internalEventId));
  return row?.correlationGroupId ?? null;
}

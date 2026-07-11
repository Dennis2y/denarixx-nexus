import { and, eq, gte, lte, ne, or } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { toEventRecord } from "./mappers.js";
import type { CorrelationKeyValues, EventRecord, FindCorrelationCandidatesParams } from "./types.js";

/**
 * Finds tenant-scoped events that share at least one correlation key
 * (systemId, entityId, deviceId, sessionId, traceId, requestId,
 * correlationId) with the given values, within +/- windowMinutes of
 * occurredAt. This is the *candidate lookup* the Correlation Engine
 * (@denarixx/incident-intelligence) builds its grouping decision on - it
 * returns raw matching events, it does not decide what a "correlation"
 * means (that grouping/write logic lives in incident-intelligence, keeping
 * this package a pure read/write data layer).
 *
 * Returns EventRecord (not StoredEvent) because the caller needs the
 * internal database id to write correlation_group_events rows.
 */
export async function findCorrelationCandidates(
  db: NexusDb,
  tenant: TenantContext,
  params: FindCorrelationCandidatesParams
): Promise<EventRecord[]> {
  const keyConditions = [];
  if (params.systemId) keyConditions.push(eq(schema.events.systemId, params.systemId));
  if (params.entityId) keyConditions.push(eq(schema.events.entityId, params.entityId));
  if (params.deviceId) keyConditions.push(eq(schema.events.deviceId, params.deviceId));
  if (params.sessionId) keyConditions.push(eq(schema.events.sessionId, params.sessionId));
  if (params.traceId) keyConditions.push(eq(schema.events.traceId, params.traceId));
  if (params.requestId) keyConditions.push(eq(schema.events.requestId, params.requestId));
  if (params.correlationId) keyConditions.push(eq(schema.events.correlationId, params.correlationId));

  if (keyConditions.length === 0) {
    return [];
  }

  const target = new Date(params.occurredAt);
  const windowMs = params.windowMinutes * 60_000;
  const windowStart = new Date(target.getTime() - windowMs);
  const windowEnd = new Date(target.getTime() + windowMs);

  const conditions = [
    eq(schema.events.tenantId, tenant.tenantId),
    or(...keyConditions),
    gte(schema.events.occurredAt, windowStart),
    lte(schema.events.occurredAt, windowEnd)
  ];
  if (params.excludeEventId) {
    conditions.push(ne(schema.events.eventId, params.excludeEventId));
  }

  const rows = await db
    .select()
    .from(schema.events)
    .where(and(...conditions))
    .orderBy(schema.events.occurredAt);

  if (rows.length === 0) return [];

  const evidenceRows = await db
    .select()
    .from(schema.evidence)
    .where(
      or(...rows.map((row) => eq(schema.evidence.eventId, row.id)))
    );

  return rows.map((row) => toEventRecord(row, evidenceRows));
}

/**
 * Which correlation keys, of the ones present on `values`, does `row`
 * actually share? Used by the Correlation Engine to record `matchedOn` for
 * transparency (never as an AI-style "reason").
 */
export function matchedCorrelationKeys(
  values: CorrelationKeyValues,
  row: Pick<EventRecord, "systemId" | "entityId" | "deviceId" | "sessionId" | "traceId" | "requestId" | "correlationId">
): string[] {
  const matched: string[] = [];
  if (values.systemId && values.systemId === row.systemId) matched.push("systemId");
  if (values.entityId && values.entityId === row.entityId) matched.push("entityId");
  if (values.deviceId && values.deviceId === row.deviceId) matched.push("deviceId");
  if (values.sessionId && values.sessionId === row.sessionId) matched.push("sessionId");
  if (values.traceId && values.traceId === row.traceId) matched.push("traceId");
  if (values.requestId && values.requestId === row.requestId) matched.push("requestId");
  if (values.correlationId && values.correlationId === row.correlationId) matched.push("correlationId");
  return matched;
}

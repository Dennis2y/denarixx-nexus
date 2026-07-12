import { asc, isNull } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

export interface PendingRiskEvent {
  /** Internal events.id - only used for logging, never passed across a tenant boundary. */
  internalId: string;
  /** Public events.eventId - what @denarixx/risk-engine's evaluateRiskForEvent expects. */
  eventId: string;
  tenantId: string;
}

/**
 * Finds events across *all* tenants that have never been risk-evaluated
 * (events.riskEvaluatedAt IS NULL), oldest first. This is a cross-tenant
 * query by design - the worker is a single background process serving
 * every tenant, unlike nexus-api's per-request tenant scoping.
 *
 * `events_risk_evaluated_at_idx` (see @denarixx/database's events schema)
 * keeps this cheap even as the table grows, since it's a simple
 * IS NULL + LIMIT scan rather than a full table scan.
 */
export async function findPendingRiskEvents(db: NexusDb, limit: number): Promise<PendingRiskEvent[]> {
  const rows = await db
    .select({ internalId: schema.events.id, eventId: schema.events.eventId, tenantId: schema.events.tenantId })
    .from(schema.events)
    .where(isNull(schema.events.riskEvaluatedAt))
    .orderBy(asc(schema.events.createdAt))
    .limit(limit);

  return rows;
}

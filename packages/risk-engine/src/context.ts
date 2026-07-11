import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { StoredEvent, EventRecord } from "@denarixx/operational-memory";
import { getEventRecordById } from "@denarixx/operational-memory";
import { getGroupIdForEvent, getCorrelationGroup } from "@denarixx/incident-intelligence";
import type { RuleSystemContext } from "@denarixx/risk-rules";

export interface RiskEvaluationContext {
  event: EventRecord;
  groupId: string | null;
  /** Public-shaped group members (including the triggering event) - what risk-rules' RuleEvaluationContext.groupEvents is built from. */
  groupEvents: StoredEvent[];
  /** Internal database ids of every group member (including the triggering event), deduplicated - what contributingEventIds is stored from. */
  groupEventInternalIds: string[];
  system: RuleSystemContext | null;
}

/**
 * Gathers everything a rule evaluation and a scoring pass need for one
 * event: the event itself, its correlation group (if any) and members,
 * and the owning system's criticality. Pure read composition - no writes
 * happen here.
 */
export async function gatherRiskEvaluationContext(
  db: NexusDb,
  tenant: TenantContext,
  eventId: string
): Promise<RiskEvaluationContext | null> {
  const event = await getEventRecordById(db, tenant, eventId);
  if (!event) return null;

  const groupId = await getGroupIdForEvent(db, event.id);

  let groupEvents: StoredEvent[] = [event];
  let groupEventInternalIds = [event.id];

  if (groupId) {
    const detail = await getCorrelationGroup(db, tenant, groupId);
    if (detail) {
      groupEvents = detail.events;
      const memberRows = await db
        .select({ eventId: schema.correlationGroupEvents.eventId })
        .from(schema.correlationGroupEvents)
        .where(eq(schema.correlationGroupEvents.correlationGroupId, groupId));
      groupEventInternalIds = Array.from(new Set(memberRows.map((r) => r.eventId)));
    }
  }

  const [systemRow] = await db
    .select()
    .from(schema.systems)
    .where(and(eq(schema.systems.tenantId, tenant.tenantId), eq(schema.systems.systemKey, event.systemId)));
  const system: RuleSystemContext | null = systemRow ? { systemId: event.systemId, criticality: systemRow.criticality } : null;

  return { event, groupId, groupEvents, groupEventInternalIds, system };
}

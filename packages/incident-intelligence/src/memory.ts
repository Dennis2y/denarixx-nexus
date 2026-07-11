import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { EventRecord } from "@denarixx/operational-memory";
import { correlateEvent } from "./correlate.js";
import { listCorrelationGroups, getCorrelationGroup, getGroupIdForEvent, type ListCorrelationGroupsParams } from "./groups.js";
import { getEventGraph } from "./graph.js";

/**
 * Single entry point nexus-api uses to reach the Correlation Engine,
 * mirroring @denarixx/operational-memory's createOperationalMemory
 * pattern.
 */
export function createIncidentIntelligence(db: NexusDb) {
  return {
    correlateEvent: (tenant: TenantContext, event: EventRecord, options?: { windowMinutes?: number }) =>
      correlateEvent(db, tenant, event, options),
    listCorrelationGroups: (tenant: TenantContext, params: ListCorrelationGroupsParams) =>
      listCorrelationGroups(db, tenant, params),
    getCorrelationGroup: (tenant: TenantContext, groupId: string) => getCorrelationGroup(db, tenant, groupId),
    getGroupIdForEvent: (internalEventId: string) => getGroupIdForEvent(db, internalEventId),
    getEventGraph: (tenant: TenantContext, eventId: string) => getEventGraph(db, tenant, eventId)
  };
}

export type IncidentIntelligence = ReturnType<typeof createIncidentIntelligence>;

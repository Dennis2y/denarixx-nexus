import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { getEventRecordById, getEventTimeline } from "@denarixx/operational-memory";
import { getCorrelationGroup, getGroupIdForEvent } from "./groups.js";
import type { EventGraph } from "./types.js";

const DEFAULT_GRAPH_WINDOW_MINUTES = 15;

/**
 * Composes the Event -> Evidence -> Related Events -> Correlation Group ->
 * Timeline relationship for a single event. This is a *read composition*
 * over data already persisted by ingestion (evidence) and the Correlation
 * Engine (correlation_group_events, the graph's actual stored edges) - it
 * does not invent any relationship that isn't already in those tables.
 */
export async function getEventGraph(db: NexusDb, tenant: TenantContext, eventId: string): Promise<EventGraph | null> {
  const event = await getEventRecordById(db, tenant, eventId);
  if (!event) return null;

  const groupId = await getGroupIdForEvent(db, event.id);
  const groupDetail = groupId ? await getCorrelationGroup(db, tenant, groupId) : null;

  const relatedEvents = groupDetail ? groupDetail.events.filter((e) => e.eventId !== event.eventId) : [];

  const timelineWindow = await getEventTimeline(db, tenant, {
    systemId: event.systemId,
    around: event.occurredAt,
    windowMinutes: DEFAULT_GRAPH_WINDOW_MINUTES,
    page: 1,
    pageSize: 50
  });

  return {
    event,
    evidence: event.evidence,
    relatedEvents,
    correlationGroup: groupDetail?.group ?? null,
    timelineWindow: timelineWindow.items
  };
}

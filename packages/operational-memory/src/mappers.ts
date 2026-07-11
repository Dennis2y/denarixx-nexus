import type { schema } from "@denarixx/database";
import type { EventRecord, StoredEvent } from "./types.js";

type EventRow = typeof schema.events.$inferSelect;
type EvidenceRow = typeof schema.evidence.$inferSelect;

export function toStoredEvent(eventRow: EventRow, evidenceRows: EvidenceRow[]): StoredEvent {
  return {
    eventId: eventRow.eventId,
    tenantId: eventRow.tenantId,
    systemId: eventRow.systemId,
    source: eventRow.source,
    edition: eventRow.edition,
    eventType: eventRow.eventType,
    occurredAt: eventRow.occurredAt.toISOString(),
    receivedAt: eventRow.receivedAt.toISOString(),
    severity: eventRow.severity,
    title: eventRow.title,
    description: eventRow.description,
    payload: eventRow.payload as Record<string, unknown>,
    correlationId: eventRow.correlationId,
    parentEventId: eventRow.parentEventId,
    entityId: eventRow.entityId,
    deviceId: eventRow.deviceId,
    sessionId: eventRow.sessionId,
    traceId: eventRow.traceId,
    requestId: eventRow.requestId,
    tags: eventRow.tags,
    createdAt: eventRow.createdAt.toISOString(),
    evidence: evidenceRows
      .filter((row) => row.eventId === eventRow.id)
      .map((row) => ({
        id: row.evidenceId,
        type: row.type,
        source: row.source,
        summary: row.summary,
        value: row.value ?? undefined,
        timestamp: row.timestamp.toISOString(),
        reliabilityScore: row.reliabilityScore,
        metadata: (row.metadata as Record<string, unknown> | null) ?? undefined
      }))
  };
}

/** Same as toStoredEvent but also carries the internal database id - see EventRecord's doc comment. */
export function toEventRecord(eventRow: EventRow, evidenceRows: EvidenceRow[]): EventRecord {
  return { id: eventRow.id, ...toStoredEvent(eventRow, evidenceRows) };
}

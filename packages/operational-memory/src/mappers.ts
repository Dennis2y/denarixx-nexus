import type { schema } from "@denarixx/database";
import type { StoredEvent } from "./types.js";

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

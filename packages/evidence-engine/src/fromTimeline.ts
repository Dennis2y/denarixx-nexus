import type { StoredEvent } from "@denarixx/operational-memory";
import type { EvidenceLink } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/**
 * One citation of the timeline window operational-memory's
 * getEventTimeline returned around the subject's system/entity - a
 * single deterministic summary evidence entry (not one per event; raw
 * events are already cited individually via buildEvidenceFromRiskAssessment's
 * "event" entries) keyed on the first/last event ids in the window so
 * re-generation against the same window always produces the same id.
 */
export function buildEvidenceFromTimeline(events: StoredEvent[], now: string): EvidenceLink | null {
  if (events.length === 0) return null;
  const first = events[0]!;
  const last = events[events.length - 1]!;
  const windowKey = `${first.systemId}:${first.eventId}:${last.eventId}`;
  return {
    id: evidenceLinkId("timeline", windowKey),
    sourceType: "timeline",
    sourceId: windowKey,
    description: `Timeline window on ${first.systemId}: ${events.length} event(s) from ${first.occurredAt} to ${last.occurredAt}.`,
    value: { eventCount: events.length, from: first.occurredAt, to: last.occurredAt },
    capturedAt: now
  };
}

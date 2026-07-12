import type { StoredEvent } from "@denarixx/operational-memory";
import { flattenTrace, type ConditionTraceNode } from "@denarixx/risk-rules";
import { average } from "@denarixx/risk-scoring";

export interface DraftEvidenceItem {
  kind: "event" | "timeline" | "correlation" | "sensorValue" | "previousIncident";
  refId: string;
  description: string;
  value?: unknown;
  weight: number;
}

const DEFAULT_EVENT_EVIDENCE_WEIGHT = 0.6;

/**
 * Builds the (never empty) list of evidence backing an assessment: one
 * item per event actually involved, one for the correlation group if any,
 * and one per matched sensor-reading condition citing the exact value
 * that triggered it. Every item is resolvable back to something real - no
 * item here is invented or inferred.
 */
export function buildEvidenceItems(params: {
  event: StoredEvent;
  groupEvents: StoredEvent[];
  groupId: string | null;
  conditionTrace: ConditionTraceNode;
}): DraftEvidenceItem[] {
  const items: DraftEvidenceItem[] = [];

  for (const event of params.groupEvents) {
    const reliabilities = event.evidence.map((e) => e.reliabilityScore);
    items.push({
      kind: "event",
      refId: event.eventId,
      description: `${event.severity} severity ${event.eventType} event on ${event.systemId} at ${event.occurredAt}`,
      weight: reliabilities.length > 0 ? average(reliabilities) : DEFAULT_EVENT_EVIDENCE_WEIGHT
    });
  }

  if (params.groupId) {
    items.push({
      kind: "correlation",
      refId: params.groupId,
      description: `Correlated with ${Math.max(0, params.groupEvents.length - 1)} other event(s) in correlation group ${params.groupId}`,
      weight: 1
    });
  }

  for (const node of flattenTrace(params.conditionTrace)) {
    if (!node.matched) continue;
    if (node.kind !== "fieldCompare" && node.kind !== "fieldVariance") continue;
    items.push({
      kind: "sensorValue",
      refId: params.event.eventId,
      description: node.description,
      value: node.factValue,
      weight: 1
    });
  }

  return items;
}

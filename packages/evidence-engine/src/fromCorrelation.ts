import type { CorrelationGroupSummary } from "@denarixx/incident-intelligence";
import type { EvidenceLink } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/** One citation of the correlation group a risk's contributing events were grouped into, if any. */
export function buildEvidenceFromCorrelationGroup(group: CorrelationGroupSummary, now: string): EvidenceLink {
  return {
    id: evidenceLinkId("correlation_group", group.id),
    sourceType: "correlation_group",
    sourceId: group.id,
    description: `Correlation group ${group.id}: ${group.eventCount} event(s) matched on [${group.matchedKeys.join(", ")}] between ${group.firstEventAt} and ${group.lastActivityAt}.`,
    value: { eventCount: group.eventCount, matchedKeys: group.matchedKeys, status: group.status },
    capturedAt: now
  };
}

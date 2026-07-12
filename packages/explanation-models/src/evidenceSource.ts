import { z } from "zod";

/**
 * The seven kinds of already-existing data an explanation statement may
 * cite. Every EvidenceLink's sourceType must be one of these, and its
 * sourceId must resolve to a real row already produced elsewhere in the
 * pipeline (an event from @denarixx/operational-memory, a correlation
 * group from @denarixx/incident-intelligence, a timeline window from
 * operational-memory's getEventTimeline, a risk rule from
 * @denarixx/risk-engine, a risk assessment from risk-engine, a decision
 * policy from @denarixx/decision-engine, or a prior/historical decision
 * assessment). Nothing here is generated - the evidence engine only ever
 * points at facts that already exist.
 */
export const EVIDENCE_SOURCE_TYPES = [
  "event",
  "correlation_group",
  "timeline",
  "risk_rule",
  "risk_assessment",
  "decision_policy",
  "historical_decision"
] as const;
export type EvidenceSourceType = (typeof EVIDENCE_SOURCE_TYPES)[number];
export const evidenceSourceTypeSchema = z.enum(EVIDENCE_SOURCE_TYPES);

export const evidenceLinkSchema = z.object({
  id: z.string().min(1),
  sourceType: evidenceSourceTypeSchema,
  sourceId: z.string().min(1),
  description: z.string().min(1),
  value: z.unknown().nullable(),
  capturedAt: z.string()
});
export type EvidenceLink = z.infer<typeof evidenceLinkSchema>;

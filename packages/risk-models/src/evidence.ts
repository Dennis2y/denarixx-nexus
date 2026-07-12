import { z } from "zod";

/**
 * One cited, verifiable piece of support behind a risk assessment. Every
 * risk MUST have at least one of these (enforced by risk-engine, not
 * here) - a risk with no evidence is a fabricated conclusion, which is
 * explicitly disallowed by the Phase 4 spec.
 *
 * `kind` + `refId` together are always resolvable back to something real:
 * an ingested event (`refId` = its public eventId), a timeline window
 * (`refId` = a synthetic window key), a correlation group (`refId` =
 * groupId), a sensor value (`refId` = eventId, `value` = the actual
 * reading cited), or a previous incident/risk (`refId` = riskId).
 */
export const riskEvidenceKindSchema = z.enum(["event", "timeline", "correlation", "sensorValue", "previousIncident"]);
export type RiskEvidenceKind = z.infer<typeof riskEvidenceKindSchema>;

export const riskEvidenceItemSchema = z.object({
  id: z.string().min(1),
  riskId: z.string().min(1),
  tenantId: z.string().min(1),
  kind: riskEvidenceKindSchema,
  refId: z.string().min(1),
  description: z.string().min(1),
  value: z.unknown().optional(),
  /** 0-1 - how strongly this item supports the assessment (e.g. evidence.reliabilityScore for a cited event, 1.0 for a hard threshold breach). */
  weight: z.number().min(0).max(1),
  createdAt: z.string()
});
export type RiskEvidenceItem = z.infer<typeof riskEvidenceItemSchema>;

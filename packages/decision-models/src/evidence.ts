import { z } from "zod";

/**
 * What a decision cites as support - deliberately broader than risk's
 * evidence kinds because a decision draws on the risk assessment itself
 * (and its own evidence/reasoning), on policy evaluation outcomes, and on
 * prior decisions for the same system/entity, not just raw events.
 */
export const decisionEvidenceKindSchema = z.enum([
  "riskAssessment",
  "riskEvidence",
  "event",
  "correlation",
  "policy",
  "historicalDecision"
]);
export type DecisionEvidenceKind = z.infer<typeof decisionEvidenceKindSchema>;

export const decisionEvidenceItemSchema = z.object({
  kind: decisionEvidenceKindSchema,
  refId: z.string().min(1),
  description: z.string().min(1),
  value: z.unknown().optional(),
  weight: z.number().min(0).max(1)
});
export type DecisionEvidenceItem = z.infer<typeof decisionEvidenceItemSchema>;

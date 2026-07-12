import { z } from "zod";

export const decisionReasoningStepKindSchema = z.enum([
  "risk_assessment_reviewed",
  "policy_evaluated",
  "option_generated",
  "option_ranked",
  "trade_off_analyzed",
  "evidence_cited"
]);
export type DecisionReasoningStepKind = z.infer<typeof decisionReasoningStepKindSchema>;

export const decisionReasoningStepSchema = z.object({
  step: z.number().int().nonnegative(),
  kind: decisionReasoningStepKindSchema,
  description: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).optional()
});
export type DecisionReasoningStep = z.infer<typeof decisionReasoningStepSchema>;

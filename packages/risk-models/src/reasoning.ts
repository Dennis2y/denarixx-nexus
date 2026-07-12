import { z } from "zod";

/**
 * One step of a structured, deterministic explanation - never free-form
 * generated prose standing in for reasoning. Every step traces back to a
 * concrete fact: a rule that matched, a specific condition's evaluated
 * value, a scoring factor's numeric contribution, or an evidence citation.
 */
export const reasoningStepKindSchema = z.enum(["rule_matched", "condition_evaluated", "scoring_factor", "evidence_cited"]);
export type ReasoningStepKind = z.infer<typeof reasoningStepKindSchema>;

export const reasoningTraceStepSchema = z.object({
  step: z.number().int().nonnegative(),
  kind: reasoningStepKindSchema,
  description: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).optional()
});
export type ReasoningTraceStep = z.infer<typeof reasoningTraceStepSchema>;

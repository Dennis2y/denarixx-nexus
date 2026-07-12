import { z } from "zod";

/**
 * A deterministic record of one risk rule's evaluation against the
 * evaluation context that produced the explained risk assessment -
 * snapshotted (name/riskType/category copied verbatim) so the
 * explanation remains meaningful even if the live rule is later edited
 * or disabled. Sourced from @denarixx/risk-engine's already-computed
 * condition trace; never re-evaluated.
 */
export const ruleMatchSchema = z.object({
  ruleId: z.string().min(1).nullable(),
  ruleName: z.string().min(1),
  riskType: z.string().min(1),
  category: z.string().min(1),
  matched: z.boolean(),
  conditionSummary: z.string().min(1)
});
export type RuleMatch = z.infer<typeof ruleMatchSchema>;

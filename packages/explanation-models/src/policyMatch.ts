import { z } from "zod";

/**
 * A deterministic record of one decision policy's evaluation against the
 * evaluation context that produced the explained decision assessment -
 * snapshotted (name/effect copied verbatim) for the same
 * survives-later-edits reason ruleMatchSchema documents. Sourced from
 * @denarixx/decision-policies' already-computed PolicyEvaluationResult;
 * never re-evaluated.
 */
export const policyMatchSchema = z.object({
  policyId: z.string().min(1).nullable(),
  policyName: z.string().min(1),
  effect: z.string().min(1),
  matched: z.boolean(),
  blocked: z.boolean(),
  requiredApprovalRoles: z.array(z.string().min(1))
});
export type PolicyMatch = z.infer<typeof policyMatchSchema>;

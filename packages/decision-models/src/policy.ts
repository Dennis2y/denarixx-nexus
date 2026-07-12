import { z } from "zod";
import { policyConditionNodeSchema } from "./condition.js";
import { approvalRequirementSchema } from "./approval.js";

/**
 * What happens when a policy's condition tree matches a candidate
 * decision option:
 * - `allow` - no effect beyond recording that this policy was evaluated
 *   (useful for explicit "yes, this is fine" documentation policies).
 * - `block` - the option is removed from the candidate set entirely
 *   (never offered, not even as an alternative).
 * - `require_approval` - the option remains a candidate but gets the
 *   approval requirement in `effectParams.approval` attached to it.
 * - `adjust_priority` - shifts the resulting decision's priority by
 *   `effectParams.priorityDelta` steps along DECISION_PRIORITIES (positive
 *   = more urgent), clamped to the valid range.
 */
export const DECISION_POLICY_EFFECTS = ["allow", "block", "require_approval", "adjust_priority"] as const;
export const decisionPolicyEffectSchema = z.enum(DECISION_POLICY_EFFECTS);
export type DecisionPolicyEffect = z.infer<typeof decisionPolicyEffectSchema>;

export const decisionPolicyEffectParamsSchema = z.object({
  approval: approvalRequirementSchema.optional(),
  priorityDelta: z.number().int().optional()
});
export type DecisionPolicyEffectParams = z.infer<typeof decisionPolicyEffectParamsSchema>;

/**
 * A configurable decision policy - stored data (a PolicyConditionNode
 * tree), interpreted generically by @denarixx/decision-policies. Covers
 * every category the spec's "DECISION POLICY ENGINE" section lists
 * (tenant-specific, system-specific, time-based, maintenance windows,
 * regulatory constraints, approval requirements, custom business logic)
 * through the same generic mechanism - `policyType` is a free descriptive
 * label, not a different code path per category.
 */
export const decisionPolicyDefinitionSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  policyType: z.string().min(1).max(100),
  conditions: policyConditionNodeSchema,
  effect: decisionPolicyEffectSchema,
  effectParams: decisionPolicyEffectParamsSchema.nullable(),
  enabled: z.boolean(),
  /** Lower evaluates first; ties broken by insertion order. Matters mainly for adjust_priority stacking. */
  priority: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type DecisionPolicyDefinition = z.infer<typeof decisionPolicyDefinitionSchema>;

export const decisionPolicyInputSchema = decisionPolicyDefinitionSchema
  .omit({ id: true, tenantId: true, createdAt: true, updatedAt: true })
  .extend({ enabled: z.boolean().default(true), priority: z.number().int().default(0) });
export type DecisionPolicyInput = z.infer<typeof decisionPolicyInputSchema>;

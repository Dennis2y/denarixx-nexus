import type { PolicyMatch } from "@denarixx/explanation-models";
import type { DecisionAssessment, DecisionPolicyDefinition } from "@denarixx/decision-models";

/**
 * Reconstructs one PolicyMatch per policy that actually matched the
 * decision's evaluation context. `blocked` is read directly off the
 * policy's own effect (a "block" policy that matched always blocked its
 * target candidate type). `requiredApprovalRoles` is attributed from the
 * decision's own requiredApprovals list to every require_approval-effect
 * policy collectively - decision-engine does not track which specific
 * policy produced which specific approval slot, so when more than one
 * require_approval policy matched this is an aggregate, not a
 * per-policy breakdown (callers needing exact per-policy attribution
 * should treat a multi-require_approval-policy match as a known
 * limitation - see @denarixx/explainability-engine's limitations field).
 */
export function buildPolicyMatches(decision: DecisionAssessment, matchedPolicies: DecisionPolicyDefinition[]): PolicyMatch[] {
  const requireApprovalPolicies = matchedPolicies.filter((p) => p.effect === "require_approval");
  const aggregateRoles = decision.requiredApprovals.map((a) => a.role);

  return matchedPolicies.map((policy) => ({
    policyId: policy.id,
    policyName: policy.name,
    effect: policy.effect,
    matched: true,
    blocked: policy.effect === "block",
    requiredApprovalRoles: policy.effect === "require_approval" && requireApprovalPolicies.length > 0 ? aggregateRoles : []
  }));
}

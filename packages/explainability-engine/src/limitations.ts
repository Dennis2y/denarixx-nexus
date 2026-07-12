import type { PolicyMatch } from "@denarixx/explanation-models";
import type { ExplainabilityContext } from "./context.js";

/**
 * A deterministic list of anything this explanation could not fully
 * ground or attribute - never silently omitted, always surfaced so a
 * reader knows exactly what the report does and doesn't cover. Every
 * entry here corresponds to a real, checkable condition (missing rule
 * definition, no correlation group, aggregate policy attribution),
 * never a vague disclaimer.
 */
export function deriveLimitations(context: ExplainabilityContext, policyMatches: PolicyMatch[]): string[] {
  const limitations: string[] = [];

  if (!context.matchedRule) {
    limitations.push("The originating risk rule definition could not be resolved (it may have been edited or deleted since this assessment was produced); rule identity is reconstructed from the assessment's own snapshotted reasoning trace.");
  }

  if (!context.correlationGroup && context.risk.supportingEvidence.some((e) => e.kind === "correlation")) {
    limitations.push("The risk assessment cites a correlation group that could not be resolved (it may have been merged or deleted); the citation is preserved as recorded, not re-derived.");
  }

  if (context.timelineEvents.length === 0) {
    limitations.push("No timeline window could be reconstructed around this assessment's system/time.");
  }

  const requireApprovalPolicyCount = policyMatches.filter((p) => p.effect === "require_approval").length;
  if (requireApprovalPolicyCount > 1) {
    limitations.push("More than one require_approval policy matched; required-approval roles are attributed in aggregate, not per policy.");
  }

  if (context.subjectType === "decision_assessment" && context.matchedPolicies.length === 0) {
    limitations.push("No decision policies could be resolved for this decision's policy_evaluated reasoning step.");
  }

  return limitations;
}

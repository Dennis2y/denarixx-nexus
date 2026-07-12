import type { NarrativeInput } from "./input.js";
import { targetLabel } from "./target.js";

/** Actionable - what to do right now, what approvals are pending, and how to roll back if it goes wrong. */
export function buildOperatorNarrative(input: NarrativeInput): string {
  const target = targetLabel(input.risk.systemId, input.risk.entityId);
  if (!input.decision) {
    return `No action has been recommended for ${target} yet. Current risk level: ${input.risk.riskLevel}. ${input.risk.recommendation}`;
  }
  const decision = input.decision;
  const approvalText =
    decision.requiredApprovals.length > 0
      ? ` Requires approval from: ${decision.requiredApprovals.map((a) => a.role).join(", ")} before execution.`
      : " No approval required before execution.";
  const constraintText = decision.executionConstraints.requiresMaintenanceWindow
    ? " Must be executed within a maintenance window."
    : "";
  return (
    `Recommended action on ${target}: ${decision.decisionType} (${decision.recommendedAction.description}).` +
    ` Estimated duration: ${decision.executionConstraints.estimatedDurationMinutes ?? "unspecified"} minute(s).` +
    approvalText +
    constraintText +
    ` Rollback strategy: ${decision.rollbackStrategy}`
  );
}

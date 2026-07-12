import type { NarrativeInput } from "./input.js";

/** Compliance-focused - evidence coverage, policy compliance, and the approval trail, for someone reviewing the decision after the fact. */
export function buildAuditorNarrative(input: NarrativeInput): string {
  const evidenceText = `${input.evidenceLinks.length} evidence citation(s) recorded; evidence completeness ${(input.evidenceCompleteness * 100).toFixed(0)}% of reasoning steps.`;
  const complianceText = input.decision
    ? `Decision is ${input.decision.recommendedAction.policyCompliant ? "policy-compliant" : "NOT policy-compliant"}; ${input.policyMatches.length} polic(y/ies) evaluated, ${input.policyMatches.filter((p) => p.blocked).length} blocked candidate(s).`
    : "No decision has been generated for this risk assessment yet.";
  const approvalText =
    input.decision && input.decision.requiredApprovals.length > 0
      ? ` Required approvals: ${input.decision.requiredApprovals.map((a) => `${a.role} (${a.reason})`).join("; ")}.`
      : "";
  return [evidenceText, complianceText + approvalText].join(" ");
}

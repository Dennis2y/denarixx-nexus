import type { NarrativeInput } from "./input.js";
import { targetLabel } from "./target.js";

/** Short, business-focused - what happened, how severe, what's recommended, and how confident we are. No jargon, no step-by-step trace. */
export function buildExecutiveNarrative(input: NarrativeInput): string {
  const target = targetLabel(input.risk.systemId, input.risk.entityId);
  const risk = `${input.risk.riskLevel} risk (${input.risk.riskScore}/100) detected on ${target}: ${input.risk.summary}`;
  const action = input.decision
    ? ` Recommended action: ${input.decision.decisionType} (priority ${input.decision.priority}), estimated to reduce risk by ${(input.decision.estimatedRiskReduction * 100).toFixed(0)}%.`
    : " No decision has been generated for this risk yet.";
  const confidence = ` Overall explanation confidence: ${(input.confidence * 100).toFixed(0)}%.`;
  return risk + action + confidence;
}

import type { NarrativeInput } from "./input.js";

/** Rule/policy/scoring detail and the full trace-type sequence - for engineers debugging why the system concluded what it did. */
export function buildTechnicalNarrative(input: NarrativeInput): string {
  const rule = input.ruleMatches[0];
  const ruleText = rule
    ? `Rule "${rule.ruleName}" (${rule.riskType}/${rule.category}) matched: ${rule.conditionSummary}.`
    : "No rule match record available.";
  const scoreText = `Risk scored ${input.risk.riskScore}/100 (${input.risk.riskLevel}, confidence ${(input.risk.confidence * 100).toFixed(2)}).`;
  const policyText =
    input.policyMatches.length > 0
      ? `${input.policyMatches.length} decision polic(y/ies) evaluated: ${input.policyMatches
          .map((p) => `"${p.policyName}" (${p.effect}${p.blocked ? ", blocked" : ""})`)
          .join(", ")}.`
      : "No decision policies evaluated (no decision generated yet).";
  const chainText = `Reasoning chain: ${input.reasoningChain.map((s) => s.traceType).join(" -> ")}.`;
  return [ruleText, scoreText, policyText, chainText].join(" ");
}

import type { RuleMatch } from "@denarixx/explanation-models";
import type { RiskAssessment, RiskRuleDefinition } from "@denarixx/risk-models";

/**
 * Reconstructs the RuleMatch record for the one rule that actually
 * produced this risk assessment - risk-engine only ever persists an
 * assessment after exactly one rule's conditions matched, so there is
 * always exactly one. `conditionSummary` counts matched vs. total
 * condition_evaluated steps already present in risk.reasoningTrace
 * (built by @denarixx/risk-explanations); nothing is re-evaluated here.
 */
export function buildRuleMatches(risk: RiskAssessment, matchedRule: RiskRuleDefinition | null): RuleMatch[] {
  const ruleMatchedStep = risk.reasoningTrace.find((s) => s.kind === "rule_matched");
  const conditionSteps = risk.reasoningTrace.filter((s) => s.kind === "condition_evaluated");
  const matchedCount = conditionSteps.filter((s) => (s.detail as Record<string, unknown> | undefined)?.matched === true).length;
  const totalCount = conditionSteps.length;

  const ruleId = matchedRule?.id ?? (ruleMatchedStep?.detail?.ruleId as string | undefined) ?? null;
  const ruleName = matchedRule?.name ?? risk.riskType;
  const riskType = (ruleMatchedStep?.detail?.riskType as string | undefined) ?? risk.riskType;
  const category = (ruleMatchedStep?.detail?.category as string | undefined) ?? risk.category;

  return [
    {
      ruleId,
      ruleName,
      riskType,
      category,
      matched: true,
      conditionSummary: totalCount > 0 ? `${matchedCount} of ${totalCount} condition(s) matched` : "No condition trace recorded"
    }
  ];
}

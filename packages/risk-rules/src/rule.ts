import type { RiskRuleDefinition } from "@denarixx/risk-models";
import type { RuleEvaluationContext } from "./context.js";
import { evaluateConditionTree, type ConditionTraceNode } from "./evaluate.js";

export interface RuleEvaluationResult {
  rule: RiskRuleDefinition;
  matched: boolean;
  trace: ConditionTraceNode;
}

/** Evaluates one rule's condition tree against a context. Disabled rules are the caller's concern (see evaluateRules), not filtered here. */
export function evaluateRule(rule: RiskRuleDefinition, context: RuleEvaluationContext): RuleEvaluationResult {
  const trace = evaluateConditionTree(rule.conditions, context);
  return { rule, matched: trace.matched, trace };
}

/**
 * Evaluates every enabled rule against the same context and returns one
 * result per rule (matched and unmatched both included, so a caller can
 * explain "why nothing fired" too, not just "why something did").
 */
export function evaluateRules(rules: RiskRuleDefinition[], context: RuleEvaluationContext): RuleEvaluationResult[] {
  return rules.filter((rule) => rule.enabled).map((rule) => evaluateRule(rule, context));
}

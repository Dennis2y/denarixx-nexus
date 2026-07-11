import { flattenTrace } from "@denarixx/risk-rules";
import type { ReasoningTraceStep } from "@denarixx/risk-models";
import type { ExplanationInput } from "./input.js";

/**
 * Builds the full, structured reasoningTrace: which rule matched, every
 * condition node it was built from (matched *and* unmatched, so "why
 * didn't this escalate further" is answerable too), every scoring
 * factor's numeric contribution, and every evidence citation. Nothing
 * here is prose standing in for a fact - every step points at a concrete,
 * already-computed value.
 */
export function buildReasoningTrace(input: ExplanationInput): ReasoningTraceStep[] {
  const steps: ReasoningTraceStep[] = [];
  let step = 0;

  steps.push({
    step: step++,
    kind: "rule_matched",
    description: `Rule "${input.rule.name}" (riskType: ${input.rule.riskType}, category: ${input.rule.category}) matched within a ${input.rule.windowMinutes}-minute window.`,
    detail: { ruleId: input.rule.id, riskType: input.rule.riskType, category: input.rule.category, windowMinutes: input.rule.windowMinutes }
  });

  for (const node of flattenTrace(input.conditionTrace)) {
    steps.push({
      step: step++,
      kind: "condition_evaluated",
      description: node.description,
      detail: { conditionKind: node.kind, matched: node.matched, factValue: node.factValue }
    });
  }

  for (const factor of input.scoring.factors) {
    steps.push({
      step: step++,
      kind: "scoring_factor",
      description: `${factor.factor}: raw=${JSON.stringify(factor.rawValue)}, normalized=${factor.normalized.toFixed(3)}, weight=${factor.weight}, contribution=${factor.contribution.toFixed(4)}`,
      detail: { ...factor }
    });
  }

  for (const item of input.evidence) {
    steps.push({
      step: step++,
      kind: "evidence_cited",
      description: item.description,
      detail: { kind: item.kind, refId: item.refId, weight: item.weight, value: item.value }
    });
  }

  if (input.mergedGroupNote) {
    steps.push({
      step: step++,
      kind: "evidence_cited",
      description: input.mergedGroupNote,
      detail: {}
    });
  }

  return steps;
}

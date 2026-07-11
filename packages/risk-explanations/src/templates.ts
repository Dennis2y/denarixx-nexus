import type { RiskLevel } from "@denarixx/risk-models";
import type { ExplanationInput } from "./input.js";

function targetLabel(systemId: string, entityId: string | null): string {
  return entityId ? `${systemId} (entity ${entityId})` : systemId;
}

/**
 * Deterministic, template-filled summary - every value substituted in is
 * a concrete field from already-computed data (rule name/category,
 * scoring result, evidence count, target). No free-text generation, no
 * model call; the exact same input always produces the exact same
 * string.
 */
export function buildSummary(input: ExplanationInput): string {
  const target = targetLabel(input.systemId, input.entityId);
  const matchedConditionCount = countMatchedLeaves(input);
  return (
    `${input.rule.category} risk "${input.rule.name}" detected on ${target}: ` +
    `${matchedConditionCount} matching condition(s) under rule "${input.rule.riskType}", ` +
    `risk level ${input.scoring.level} (score ${input.scoring.score}/100, confidence ${(input.scoring.confidence * 100).toFixed(0)}%), ` +
    `supported by ${input.evidence.length} piece(s) of evidence.`
  );
}

function countMatchedLeaves(input: ExplanationInput): number {
  let count = 0;
  const visit = (node: ExplanationInput["conditionTrace"]) => {
    if (!node.children) {
      if (node.matched) count += 1;
      return;
    }
    for (const child of node.children) visit(child);
  };
  visit(input.conditionTrace);
  return count;
}

/**
 * One deterministic recommendation template per risk level - filled with
 * the same concrete fields as the summary. Editing the wording here never
 * requires touching risk-engine or any route handler (rules/templates
 * stay decoupled from orchestration), and there is nothing generative
 * about it: it is a lookup by `RiskLevel` plus string interpolation.
 */
const RECOMMENDATION_TEMPLATES: Record<RiskLevel, (input: ExplanationInput) => string> = {
  NONE: (input) => `No action required for ${targetLabel(input.systemId, input.entityId)} at this time.`,
  LOW: (input) =>
    `Monitor ${targetLabel(input.systemId, input.entityId)} for recurrence of "${input.rule.riskType}"; no immediate action required.`,
  MEDIUM: (input) =>
    `Review ${targetLabel(input.systemId, input.entityId)} within the next business day; investigate "${input.rule.riskType}" (${input.rule.category}).`,
  HIGH: (input) =>
    `Investigate ${targetLabel(input.systemId, input.entityId)} within 1 hour; escalate if "${input.rule.riskType}" recurs before then.`,
  CRITICAL: (input) =>
    `Immediate action required on ${targetLabel(input.systemId, input.entityId)}: escalate "${input.rule.riskType}" (${input.rule.category}) to on-call now.`
};

export function buildRecommendation(input: ExplanationInput): string {
  return RECOMMENDATION_TEMPLATES[input.scoring.level](input);
}

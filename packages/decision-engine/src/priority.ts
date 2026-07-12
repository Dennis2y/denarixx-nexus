import type { RiskLevel } from "@denarixx/risk-models";
import { DECISION_PRIORITIES, type DecisionPriority } from "@denarixx/decision-models";

/**
 * Deterministic base priority index per risk level - RISK_LEVELS and
 * DECISION_PRIORITIES are both 5-element ordered lists but do not name
 * the same things, so this is an explicit documented mapping rather than
 * an implicit index reuse. CRITICAL risk starts at CRITICAL priority
 * (skipping URGENT) since a CRITICAL risk with no further adjustment
 * should never be under-prioritized by default.
 */
const RISK_LEVEL_BASE_PRIORITY_INDEX: Record<RiskLevel, number> = {
  NONE: 0,
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 4
};

/** A decisionScore at or above this threshold bumps priority one step further - a very strong recommendation deserves more urgency than the risk level alone implies. */
const HIGH_SCORE_PRIORITY_BUMP_THRESHOLD = 90;

function clampIndex(index: number): number {
  return Math.min(DECISION_PRIORITIES.length - 1, Math.max(0, index));
}

/**
 * Deterministic priority derivation: risk level sets the base, decision
 * policies' aggregate priorityDelta (from @denarixx/decision-policies'
 * evaluatePolicies) shifts it, and a very high decisionScore can bump it
 * one further step. Every input is already itself deterministic, so this
 * whole function is a pure lookup/arithmetic composition - no inference.
 */
export function derivePriority(riskLevel: RiskLevel, policyPriorityDelta: number, decisionScore: number): DecisionPriority {
  let index = RISK_LEVEL_BASE_PRIORITY_INDEX[riskLevel] + policyPriorityDelta;
  if (decisionScore >= HIGH_SCORE_PRIORITY_BUMP_THRESHOLD) index += 1;
  return DECISION_PRIORITIES[clampIndex(index)]!;
}

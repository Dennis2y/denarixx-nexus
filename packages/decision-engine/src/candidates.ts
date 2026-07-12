import type { RiskLevel } from "@denarixx/risk-models";

/**
 * Deterministic candidate decisionType menu per risk level - the option
 * generator's starting point (Phase 5 spec: "must generate multiple
 * candidate actions, never only one"). Every list has at least 3 entries
 * and always includes "Monitor" (the universally-safe, essentially never
 * policy-blocked baseline) so ranking always has a valid fallback even if
 * every other candidate for this evaluation gets blocked by policy.
 *
 * This is a fixed table, not a per-tenant configurable one, in Phase 5 -
 * a documented scoped-down decision analogous to risk-scoring's
 * RISK_SCORING_CAPS. Making this tenant-configurable (e.g. via a
 * dedicated table or decision_policies-driven candidate injection) is a
 * natural extension, called out in the Phase 5 final report's "known
 * limitations".
 */
export const DECISION_CANDIDATE_SETS_BY_RISK_LEVEL: Record<RiskLevel, string[]> = {
  NONE: ["Monitor", "Ignore", "ManualReview"],
  LOW: ["Monitor", "Investigate", "ManualReview"],
  MEDIUM: ["Investigate", "Reconfigure", "Escalate", "Monitor"],
  HIGH: ["Restart", "Reconfigure", "Isolate", "Escalate", "Monitor"],
  CRITICAL: ["Shutdown", "Isolate", "Quarantine", "Restart", "Escalate", "Monitor"]
};

export function generateCandidateDecisionTypes(riskLevel: RiskLevel): string[] {
  return DECISION_CANDIDATE_SETS_BY_RISK_LEVEL[riskLevel];
}

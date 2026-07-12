import type { TrustConflict, TrustFactor, TrustScoringWeights, TrustConflictSeverity } from "@denarixx/trust-models";
import { clamp01 } from "./normalize.js";

/** Fixed, documented severity weights - minor conflicts matter, but major ones dominate. */
const SEVERITY_WEIGHTS: Record<TrustConflictSeverity, number> = {
  minor: 0.1,
  moderate: 0.25,
  major: 0.5
};

/**
 * The "conflict penalty" trust dimension named by the Phase 7 spec: the
 * sum of every detected conflict's severity weight, capped at 1. Unlike
 * the other four dimensions, a *higher* normalized value here means
 * *less* trustworthy - @denarixx/trust-scoring subtracts this
 * dimension's contribution instead of adding it, which is documented at
 * the point of combination rather than hidden in this factor's shape.
 */
export function computeConflictPenaltyFactor(conflicts: TrustConflict[], weights: TrustScoringWeights): TrustFactor {
  const rawPenalty = conflicts.reduce((sum, conflict) => sum + SEVERITY_WEIGHTS[conflict.severity], 0);
  const normalized = clamp01(rawPenalty);
  const weight = weights.conflictPenalty;
  return {
    dimension: "conflict_penalty",
    rawValue: rawPenalty,
    normalized,
    weight,
    contribution: normalized * weight,
    rationale:
      conflicts.length > 0
        ? `${conflicts.length} conflict(s) detected, severity-weighted penalty ${normalized.toFixed(2)}.`
        : "No conflicts detected."
  };
}

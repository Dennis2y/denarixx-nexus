import type { TrustConflict, TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import type { ConflictAnalysisInputs } from "./inputs.js";
import { detectConflicts } from "./conflicts.js";
import { computeAgreementFactor } from "./agreement.js";
import { computeFreshnessFactor } from "./freshness.js";
import { computeConflictPenaltyFactor } from "./penalty.js";

export interface ConflictAnalysisResult {
  conflicts: TrustConflict[];
  agreementScore: number;
  agreementFactor: TrustFactor;
  freshnessScore: number;
  freshnessFactor: TrustFactor;
  conflictPenalty: number;
  conflictPenaltyFactor: TrustFactor;
}

/**
 * Single entry point @denarixx/trust-engine calls for the "agreement",
 * "freshness", and "conflict_penalty" dimensions plus the full conflict
 * list, all derived from the same already-computed inputs so they never
 * disagree with each other about what data they saw.
 */
export function assessConflicts(inputs: ConflictAnalysisInputs, weights: TrustScoringWeights): ConflictAnalysisResult {
  const conflicts = detectConflicts(inputs);
  const agreementFactor = computeAgreementFactor(conflicts, inputs.ruleMatches, inputs.policyMatches, weights);
  const freshnessFactor = computeFreshnessFactor(inputs.evidenceLinks, inputs.now, inputs.freshnessHalfLifeMinutes, weights);
  const conflictPenaltyFactor = computeConflictPenaltyFactor(conflicts, weights);

  return {
    conflicts,
    agreementScore: agreementFactor.normalized,
    agreementFactor,
    freshnessScore: freshnessFactor.normalized,
    freshnessFactor,
    conflictPenalty: conflictPenaltyFactor.normalized,
    conflictPenaltyFactor
  };
}

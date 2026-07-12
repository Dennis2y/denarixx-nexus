import type { TrustConflict } from "@denarixx/trust-models";
import type { ConflictAnalysisInputs } from "./inputs.js";
import { detectEvidenceContradictions } from "./detectors/contradiction.js";
import { detectMissingEvidence } from "./detectors/missingEvidence.js";
import { detectStaleEvidence } from "./detectors/staleEvidence.js";
import { detectSourceDisagreement } from "./detectors/sourceDisagreement.js";
import { detectUnresolvedLimitations } from "./detectors/unresolvedLimitations.js";

/**
 * Runs every conflict detector and concatenates the results - each
 * detector is independent and order-stable, so the combined list is
 * deterministic for the same inputs.
 */
export function detectConflicts(inputs: ConflictAnalysisInputs): TrustConflict[] {
  return [
    ...detectEvidenceContradictions(inputs.ruleMatches, inputs.now),
    ...detectMissingEvidence(inputs.evidenceLinks, inputs.now),
    ...detectStaleEvidence(inputs.evidenceLinks, inputs.now, inputs.freshnessHalfLifeMinutes),
    ...detectSourceDisagreement(inputs.policyMatches, inputs.now),
    ...detectUnresolvedLimitations(inputs.limitations, inputs.now)
  ];
}

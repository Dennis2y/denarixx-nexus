export type { ConflictAnalysisInputs } from "./inputs.js";

export { detectEvidenceContradictions } from "./detectors/contradiction.js";
export { detectMissingEvidence } from "./detectors/missingEvidence.js";
export { detectStaleEvidence } from "./detectors/staleEvidence.js";
export { detectSourceDisagreement } from "./detectors/sourceDisagreement.js";
export { detectUnresolvedLimitations } from "./detectors/unresolvedLimitations.js";

export { detectConflicts } from "./conflicts.js";
export { computeAgreementFactor } from "./agreement.js";
export { computeFreshnessFactor } from "./freshness.js";
export { computeConflictPenaltyFactor } from "./penalty.js";

export { assessConflicts } from "./assess.js";
export type { ConflictAnalysisResult } from "./assess.js";

export { clamp01, average, timeDecayFactor } from "./normalize.js";

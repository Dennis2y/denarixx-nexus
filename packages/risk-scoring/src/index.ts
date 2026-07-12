export type { RiskScoringInputs } from "./inputs.js";
export { clamp01, normalizeCount, timeDecayFactor, average } from "./normalize.js";
export { normalizeSeverity } from "./severity.js";
export { RISK_SCORING_CAPS, DEFAULT_TIME_DECAY_HALF_LIFE_MINUTES, MIN_EVIDENCE_FOR_FULL_CONFIDENCE } from "./caps.js";
export { computeRiskScore, scoreToRiskLevel, computeConfidence } from "./score.js";
export type { RiskFactorScore, RiskScoringResult } from "./score.js";

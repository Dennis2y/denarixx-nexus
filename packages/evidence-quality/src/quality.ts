import { clamp01 } from "./normalize.js";

/**
 * Evidence quality (0-1) is not one of the five weighted trust dimensions
 * itself (only "evidence quantity" is - see @denarixx/trust-models'
 * TRUST_DIMENSIONS); it is contextual color reported alongside the trust
 * assessment, the same "supplementary, not double-counted" role
 * @denarixx/risk-scoring's own `confidence` field plays relative to the
 * risk score. Per `docs/architecture.md`'s "Readiness for Phase 7", this
 * is a direct pass-through of the subject's own
 * `ExplainabilityReport.evidenceCompleteness` (already real and queryable
 * today) - never re-derived, so it can never drift from what
 * Explainability already reported.
 */
export function deriveEvidenceQualityScore(evidenceCompleteness: number): number {
  return clamp01(evidenceCompleteness);
}

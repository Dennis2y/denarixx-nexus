import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { normalizeCount, clamp01 } from "./normalize.js";

/**
 * The "evidence quantity" trust dimension named by the Phase 7 spec: how
 * many distinct, already-real evidence citations (from
 * @denarixx/explainability-engine's own `evidenceLinks`, never re-derived)
 * back the subject being trusted. Diminishing returns beyond
 * `minEvidenceForFullQuantity` - the same "more evidence helps, but only
 * up to a point" shape @denarixx/risk-scoring's confidence factor already
 * established for risk assessments.
 */
export function computeEvidenceQuantityFactor(
  evidenceLinks: EvidenceLink[],
  weights: TrustScoringWeights,
  minEvidenceForFullQuantity: number
): TrustFactor {
  const count = evidenceLinks.length;
  const normalized = normalizeCount(count, minEvidenceForFullQuantity);
  const weight = weights.evidenceQuantity;
  return {
    dimension: "evidence_quantity",
    rawValue: count,
    normalized: clamp01(normalized),
    weight,
    contribution: clamp01(normalized) * weight,
    rationale: `${count} evidence link(s) cited (full quantity credit at ${minEvidenceForFullQuantity}).`
  };
}

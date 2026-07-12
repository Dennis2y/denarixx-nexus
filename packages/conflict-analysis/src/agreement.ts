import type { RuleMatch, PolicyMatch } from "@denarixx/explanation-models";
import type { TrustConflict, TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { clamp01 } from "./normalize.js";

/**
 * The "agreement" trust dimension named by the Phase 7 spec: how much the
 * subject's own rule/policy evaluations agree with each other, derived
 * directly from the evidence_contradiction/source_disagreement conflicts
 * already detected - never a separate re-evaluation. No rule or policy
 * matches at all is vacuous agreement (1), the same convention
 * @denarixx/evidence-engine's computeEvidenceCompleteness established for
 * an empty reasoning chain.
 */
export function computeAgreementFactor(
  conflicts: TrustConflict[],
  ruleMatches: RuleMatch[],
  policyMatches: PolicyMatch[],
  weights: TrustScoringWeights
): TrustFactor {
  const totalMatches = ruleMatches.length + policyMatches.length;
  const disagreementConflicts = conflicts.filter(
    (c) => c.type === "evidence_contradiction" || c.type === "source_disagreement"
  );

  const normalized = totalMatches === 0 ? 1 : clamp01(1 - disagreementConflicts.length / totalMatches);
  const weight = weights.agreement;
  return {
    dimension: "agreement",
    rawValue: disagreementConflicts.length,
    normalized,
    weight,
    contribution: normalized * weight,
    rationale:
      totalMatches === 0
        ? "No rule or policy matches to compare - vacuous agreement."
        : `${disagreementConflicts.length} disagreement(s) found across ${totalMatches} rule/policy match(es).`
  };
}

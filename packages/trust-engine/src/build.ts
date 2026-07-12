import type { TrustAssessment, TrustTenantConfig } from "@denarixx/trust-models";
import { assessEvidenceQuality } from "@denarixx/evidence-quality";
import { assessSourceReliability } from "@denarixx/source-reliability";
import { assessConflicts } from "@denarixx/conflict-analysis";
import type { ConflictAnalysisInputs } from "@denarixx/conflict-analysis";
import { computeTrustScore } from "@denarixx/trust-scoring";
import type { TrustFactorSet } from "@denarixx/trust-scoring";
import type { TrustContext } from "./context.js";
import { buildTrustSummary } from "./summary.js";

const GENERATOR_VERSION = "1.0.0";

/**
 * The pure heart of the Trust & Confidence Engine: given a fully-gathered
 * context, deterministically assembles the complete TrustAssessment by
 * calling each dimension package once and combining the results with
 * @denarixx/trust-scoring. Touches no database - @denarixx/trust-engine's
 * persist.ts is the only caller that writes the result anywhere.
 * Re-running this against the same context, `now`, and `config` always
 * produces byte-identical output (aside from `trustId`, assigned by the
 * caller) - the same reproducibility guarantee
 * @denarixx/explainability-engine's buildExplainabilityReport makes.
 */
export function buildTrustAssessment(context: TrustContext, trustId: string, now: string, config: TrustTenantConfig): TrustAssessment {
  const { explanation } = context;

  const evidenceQuality = assessEvidenceQuality(
    explanation.evidenceLinks,
    explanation.evidenceCompleteness,
    config.weights,
    config.minEvidenceForFullQuantity
  );
  const sourceReliability = assessSourceReliability(explanation.evidenceLinks, config.weights);

  const conflictInputs: ConflictAnalysisInputs = {
    evidenceLinks: explanation.evidenceLinks,
    limitations: explanation.limitations,
    ruleMatches: explanation.ruleMatches,
    policyMatches: explanation.policyMatches,
    now,
    freshnessHalfLifeMinutes: config.freshnessHalfLifeMinutes
  };
  const conflictResult = assessConflicts(conflictInputs, config.weights);

  const factorSet: TrustFactorSet = {
    evidenceQuantity: evidenceQuality.quantityFactor,
    sourceReliability: sourceReliability.reliabilityFactor,
    agreement: conflictResult.agreementFactor,
    freshness: conflictResult.freshnessFactor,
    conflictPenalty: conflictResult.conflictPenaltyFactor
  };
  const scoring = computeTrustScore(factorSet, config.levelThresholds);

  return {
    trustId,
    tenantId: explanation.tenantId,
    subjectType: context.subjectType,
    riskAssessmentId: explanation.riskAssessmentId,
    decisionAssessmentId: explanation.decisionAssessmentId,
    systemId: explanation.systemId,
    entityId: explanation.entityId,
    generatedAt: now,
    updatedAt: now,
    trustScore: scoring.score,
    trustLevel: scoring.level,
    factors: scoring.factors,
    conflicts: conflictResult.conflicts,
    evidenceQuantity: evidenceQuality.evidenceQuantity,
    evidenceQualityScore: evidenceQuality.evidenceQualityScore,
    sourceReliabilityScore: sourceReliability.sourceReliabilityScore,
    agreementScore: conflictResult.agreementScore,
    freshnessScore: conflictResult.freshnessScore,
    conflictPenalty: conflictResult.conflictPenalty,
    summary: buildTrustSummary(context, scoring.score, scoring.level, conflictResult.conflicts.length),
    limitations: explanation.limitations,
    generatorVersion: GENERATOR_VERSION
  };
}

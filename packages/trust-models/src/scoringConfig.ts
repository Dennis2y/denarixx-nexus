import { z } from "zod";

/**
 * Named, weighted scoring factors (see @denarixx/trust-scoring for the
 * deterministic formula each one feeds). Weights are relative
 * contributions, not required to sum to 1 - trust-scoring normalizes, the
 * same convention @denarixx/risk-models' RiskScoringWeights established.
 * Every factor here corresponds 1:1 to one of the five dimensions named
 * in the Phase 7 spec - none are invented beyond that list.
 */
export const trustScoringWeightsSchema = z.object({
  evidenceQuantity: z.number().min(0),
  sourceReliability: z.number().min(0),
  agreement: z.number().min(0),
  freshness: z.number().min(0),
  conflictPenalty: z.number().min(0)
});
export type TrustScoringWeights = z.infer<typeof trustScoringWeightsSchema>;

export const DEFAULT_TRUST_SCORING_WEIGHTS: TrustScoringWeights = {
  evidenceQuantity: 0.2,
  sourceReliability: 0.25,
  agreement: 0.25,
  freshness: 0.1,
  conflictPenalty: 0.2
};

/** Minimum score (0-1, inclusive) required to reach each level - must be non-decreasing from VERY_LOW to VERY_HIGH. */
export const trustLevelThresholdsSchema = z.object({
  VERY_LOW: z.number().min(0).max(1),
  LOW: z.number().min(0).max(1),
  MODERATE: z.number().min(0).max(1),
  HIGH: z.number().min(0).max(1),
  VERY_HIGH: z.number().min(0).max(1)
});
export type TrustLevelThresholds = z.infer<typeof trustLevelThresholdsSchema>;

export const DEFAULT_TRUST_LEVEL_THRESHOLDS: TrustLevelThresholds = {
  VERY_LOW: 0,
  LOW: 0.2,
  MODERATE: 0.45,
  HIGH: 0.7,
  VERY_HIGH: 0.88
};

export const trustTenantConfigSchema = z.object({
  tenantId: z.string().min(1),
  weights: trustScoringWeightsSchema,
  levelThresholds: trustLevelThresholdsSchema,
  /** Evidence-quantity factor reaches its normalized ceiling of 1 at this many evidence links - same "diminishing returns" convention as risk-scoring's MIN_EVIDENCE_FOR_FULL_CONFIDENCE. */
  minEvidenceForFullQuantity: z.number().int().min(1),
  /** Half-life (minutes) used by the freshness factor's exponential time-decay - same shape as risk-scoring's time-decay factor. */
  freshnessHalfLifeMinutes: z.number().min(1)
});
export type TrustTenantConfig = z.infer<typeof trustTenantConfigSchema>;

export const DEFAULT_TRUST_TENANT_CONFIG: Omit<TrustTenantConfig, "tenantId"> = {
  weights: DEFAULT_TRUST_SCORING_WEIGHTS,
  levelThresholds: DEFAULT_TRUST_LEVEL_THRESHOLDS,
  minEvidenceForFullQuantity: 5,
  freshnessHalfLifeMinutes: 240
};

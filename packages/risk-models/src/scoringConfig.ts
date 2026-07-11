import { z } from "zod";
import { riskLevelSchema } from "./level.js";

/**
 * Named, weighted scoring factors (see @denarixx/risk-scoring for the
 * deterministic formula each one feeds). Weights are relative
 * contributions, not required to sum to 1 - risk-scoring normalizes.
 * Every factor here corresponds 1:1 to one bullet in the Phase 4 spec's
 * "RISK SCORE" section - none are invented beyond that list.
 */
export const riskScoringWeightsSchema = z.object({
  severity: z.number().min(0),
  frequency: z.number().min(0),
  recurrence: z.number().min(0),
  timeDecay: z.number().min(0),
  correlationSize: z.number().min(0),
  evidenceStrength: z.number().min(0),
  systemCriticality: z.number().min(0),
  historicalOccurrence: z.number().min(0),
  activeIncidentOverlap: z.number().min(0)
});
export type RiskScoringWeights = z.infer<typeof riskScoringWeightsSchema>;

export const DEFAULT_RISK_SCORING_WEIGHTS: RiskScoringWeights = {
  severity: 0.25,
  frequency: 0.12,
  recurrence: 0.1,
  timeDecay: 0.08,
  correlationSize: 0.12,
  evidenceStrength: 0.13,
  systemCriticality: 0.1,
  historicalOccurrence: 0.06,
  activeIncidentOverlap: 0.04
};

/** Minimum score (0-100, inclusive) required to reach each level - must be non-decreasing from NONE to CRITICAL. */
export const riskLevelThresholdsSchema = z.object({
  NONE: z.number().min(0).max(100),
  LOW: z.number().min(0).max(100),
  MEDIUM: z.number().min(0).max(100),
  HIGH: z.number().min(0).max(100),
  CRITICAL: z.number().min(0).max(100)
});
export type RiskLevelThresholds = z.infer<typeof riskLevelThresholdsSchema>;

export const DEFAULT_RISK_LEVEL_THRESHOLDS: RiskLevelThresholds = {
  NONE: 0,
  LOW: 20,
  MEDIUM: 40,
  HIGH: 65,
  CRITICAL: 85
};

export const riskTenantConfigSchema = z.object({
  tenantId: z.string().min(1),
  weights: riskScoringWeightsSchema,
  levelThresholds: riskLevelThresholdsSchema,
  /** System criticality tiers used by the systemCriticality factor - keyed by the tenant's own criticality labels. */
  criticalityMultipliers: z.record(z.string(), z.number().min(0).max(1)),
  alertThresholdLevel: riskLevelSchema
});
export type RiskTenantConfig = z.infer<typeof riskTenantConfigSchema>;

export const DEFAULT_CRITICALITY_MULTIPLIERS: Record<string, number> = {
  standard: 0.4,
  elevated: 0.7,
  critical: 1
};

export const DEFAULT_RISK_TENANT_CONFIG: Omit<RiskTenantConfig, "tenantId"> = {
  weights: DEFAULT_RISK_SCORING_WEIGHTS,
  levelThresholds: DEFAULT_RISK_LEVEL_THRESHOLDS,
  criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
  alertThresholdLevel: "HIGH"
};

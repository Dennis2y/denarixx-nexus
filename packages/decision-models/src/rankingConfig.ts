import { z } from "zod";

/**
 * Named, weighted ranking factors (see @denarixx/decision-ranking for the
 * deterministic formula). Every factor here corresponds 1:1 to one bullet
 * in the Phase 5 spec's "DECISION RANKING" section - none invented beyond
 * that list. Weights are relative contributions, not required to sum to
 * 1 - decision-ranking normalizes.
 */
export const decisionRankingWeightsSchema = z.object({
  riskReduction: z.number().min(0),
  implementationCost: z.number().min(0),
  operationalImpact: z.number().min(0),
  estimatedDowntime: z.number().min(0),
  confidence: z.number().min(0),
  historicalEffectiveness: z.number().min(0),
  policyCompliance: z.number().min(0),
  businessPriority: z.number().min(0),
  timeSensitivity: z.number().min(0),
  tenantPreference: z.number().min(0)
});
export type DecisionRankingWeights = z.infer<typeof decisionRankingWeightsSchema>;

export const DEFAULT_DECISION_RANKING_WEIGHTS: DecisionRankingWeights = {
  riskReduction: 0.22,
  implementationCost: 0.1,
  operationalImpact: 0.12,
  estimatedDowntime: 0.1,
  confidence: 0.1,
  historicalEffectiveness: 0.1,
  policyCompliance: 0.12,
  businessPriority: 0.06,
  timeSensitivity: 0.05,
  tenantPreference: 0.03
};

/**
 * Per-tenant preference multiplier for a decision type, in [0, 1] - the
 * `tenantPreference` ranking factor's input. Absent entries default to
 * 0.5 (neutral) - see @denarixx/decision-ranking.
 */
export const decisionTenantPreferencesSchema = z.record(z.string(), z.number().min(0).max(1));
export type DecisionTenantPreferences = z.infer<typeof decisionTenantPreferencesSchema>;

export const decisionTenantConfigSchema = z.object({
  tenantId: z.string().min(1),
  weights: decisionRankingWeightsSchema,
  preferences: decisionTenantPreferencesSchema
});
export type DecisionTenantConfig = z.infer<typeof decisionTenantConfigSchema>;

export const DEFAULT_DECISION_TENANT_CONFIG: Omit<DecisionTenantConfig, "tenantId"> = {
  weights: DEFAULT_DECISION_RANKING_WEIGHTS,
  preferences: {}
};

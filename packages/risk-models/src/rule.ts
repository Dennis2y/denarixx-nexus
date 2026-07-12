import { z } from "zod";
import { riskCategorySchema } from "./category.js";
import { riskLevelSchema } from "./level.js";
import { conditionNodeSchema } from "./condition.js";
import { riskScoringWeightsSchema } from "./scoringConfig.js";

/**
 * A stored, configurable rule - never hardcoded in a route or in the
 * engine itself. `windowMinutes` is the rule's *own* lookback window for
 * gathering related events to evaluate multi-event conditions
 * (`fieldVariance`, `correlationSizeAtLeast`) against - independent of the
 * Correlation Engine's own grouping window, so a rule author can require
 * e.g. "within 10 minutes" regardless of how correlation groups were
 * formed.
 */
export const riskRuleDefinitionSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().min(1),
  category: riskCategorySchema,
  riskType: z.string().min(1).max(100),
  baseRiskLevel: riskLevelSchema,
  enabled: z.boolean(),
  windowMinutes: z.number().int().positive().max(24 * 60).default(10),
  conditions: conditionNodeSchema,
  weightOverrides: riskScoringWeightsSchema.partial().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type RiskRuleDefinition = z.infer<typeof riskRuleDefinitionSchema>;

/** Shape accepted when a caller creates/updates a rule - server assigns id/timestamps. */
export const riskRuleInputSchema = riskRuleDefinitionSchema.omit({
  id: true,
  tenantId: true,
  createdAt: true,
  updatedAt: true
});
export type RiskRuleInput = z.infer<typeof riskRuleInputSchema>;

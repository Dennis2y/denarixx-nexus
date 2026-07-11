import { z } from "zod";
import { riskLevelSchema } from "./level.js";
import { riskCategorySchema } from "./category.js";
import { riskStatusSchema } from "./status.js";
import { riskEvidenceItemSchema } from "./evidence.js";
import { reasoningTraceStepSchema } from "./reasoning.js";

/**
 * The full structured output of the Risk Intelligence Engine - exactly
 * the field list from the Phase 4 spec's OUTPUT section, no more, no
 * less. `riskScore` is always a deterministic 0-100 integer (see
 * @denarixx/risk-scoring); `confidence` (0-1) reflects evidence
 * quantity/quality, not the score itself - a HIGH risk can have low
 * confidence if it rests on thin evidence, and that distinction is
 * intentional, not a bug.
 */
export const riskAssessmentSchema = z.object({
  riskId: z.string().min(1),
  tenantId: z.string().min(1),
  systemId: z.string().min(1),
  entityId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  riskType: z.string().min(1),
  category: riskCategorySchema,
  riskLevel: riskLevelSchema,
  riskScore: z.number().int().min(0).max(100),
  confidence: z.number().min(0).max(1),
  status: riskStatusSchema,
  summary: z.string().min(1),
  recommendation: z.string().min(1),
  supportingEvidence: z.array(riskEvidenceItemSchema),
  contributingEvents: z.array(z.string().min(1)),
  reasoningTrace: z.array(reasoningTraceStepSchema),
  affectedAssets: z.array(z.string().min(1)),
  affectedSystems: z.array(z.string().min(1)),
  affectedEntities: z.array(z.string().min(1)),
  nextEvaluationTime: z.string().nullable()
});
export type RiskAssessment = z.infer<typeof riskAssessmentSchema>;

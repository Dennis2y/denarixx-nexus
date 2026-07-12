import { z } from "zod";
import { decisionTypeSchema } from "./type.js";
import { decisionStatusSchema } from "./status.js";
import { decisionPrioritySchema } from "./priority.js";
import { decisionOptionSchema } from "./option.js";
import { decisionReasoningStepSchema } from "./reasoning.js";
import { decisionEvidenceItemSchema } from "./evidence.js";
import { tradeOffAnalysisSchema } from "./tradeOff.js";
import { approvalRequirementSchema } from "./approval.js";
import { executionConstraintsSchema } from "./executionConstraints.js";

/**
 * The full structured output of the Decision Intelligence Engine -
 * exactly the field list from the Phase 5 spec's OUTPUT section.
 * `estimatedCost`/`estimatedBenefit`/`estimatedRiskReduction` mirror the
 * recommended option's own values (promoted to top level for easy
 * consumption); `tradeOffAnalysis` separately covers every candidate that
 * was considered, not just the winner - see @denarixx/decision-models'
 * DecisionOption/TradeOffAnalysis doc comments.
 */
export const decisionAssessmentSchema = z.object({
  decisionId: z.string().min(1),
  tenantId: z.string().min(1),
  systemId: z.string().min(1),
  entityId: z.string().nullable(),
  riskAssessmentId: z.string().min(1),
  decisionType: decisionTypeSchema,
  decisionStatus: decisionStatusSchema,
  decisionScore: z.number().int().min(0).max(100),
  confidence: z.number().min(0).max(1),
  priority: decisionPrioritySchema,
  recommendedAction: decisionOptionSchema,
  alternativeActions: z.array(decisionOptionSchema),
  reasoningTrace: z.array(decisionReasoningStepSchema),
  supportingEvidence: z.array(decisionEvidenceItemSchema),
  tradeOffAnalysis: tradeOffAnalysisSchema,
  estimatedImpact: z.string().min(1),
  estimatedCost: z.number().min(0).max(1),
  estimatedBenefit: z.number().min(0).max(1),
  estimatedRiskReduction: z.number().min(0).max(1),
  requiredApprovals: z.array(approvalRequirementSchema),
  rollbackStrategy: z.string().min(1),
  executionConstraints: executionConstraintsSchema,
  createdAt: z.string(),
  updatedAt: z.string()
});
export type DecisionAssessment = z.infer<typeof decisionAssessmentSchema>;

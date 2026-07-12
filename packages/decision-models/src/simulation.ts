import { z } from "zod";
import { decisionTypeSchema } from "./type.js";

/**
 * One deterministic "what if we took this action" run - persisted so a
 * simulation can be looked back at later, not just returned once and
 * discarded. `decisionId` is nullable because a simulation can run
 * ad-hoc against a risk assessment before any decision exists yet (the
 * spec's "what if another action is selected?" case), or against an
 * already-generated decision to compare its recommended action against
 * an alternative.
 */
export const decisionSimulationResultSchema = z.object({
  simulationId: z.string().min(1),
  tenantId: z.string().min(1),
  decisionId: z.string().nullable(),
  riskAssessmentId: z.string().min(1),
  decisionType: decisionTypeSchema,
  expectedOutcome: z.string().min(1),
  estimatedRiskReduction: z.number().min(0).max(1),
  estimatedOperationalImpact: z.string().min(1),
  assumptions: z.array(z.string().min(1)),
  createdAt: z.string()
});
export type DecisionSimulationResult = z.infer<typeof decisionSimulationResultSchema>;

export const decisionSimulateInputSchema = z.object({
  riskAssessmentId: z.string().min(1),
  decisionType: decisionTypeSchema,
  decisionId: z.string().min(1).optional()
});
export type DecisionSimulateInput = z.infer<typeof decisionSimulateInputSchema>;

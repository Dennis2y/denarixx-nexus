import { z } from "zod";

/**
 * Deterministic, declarative constraints on *when/how* the recommended
 * action may be executed - never itself an instruction to execute
 * anything (decision-engine only recommends; execution, if any, is a
 * human or a future, separate automation layer's responsibility).
 */
export const executionConstraintsSchema = z.object({
  requiresMaintenanceWindow: z.boolean(),
  prerequisiteActions: z.array(z.string().min(1)),
  estimatedDurationMinutes: z.number().int().nonnegative().nullable(),
  notes: z.string()
});
export type ExecutionConstraints = z.infer<typeof executionConstraintsSchema>;

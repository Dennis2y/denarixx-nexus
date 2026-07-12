import { z } from "zod";
import { decisionStatusSchema } from "./status.js";
import { decisionTypeSchema } from "./type.js";

/**
 * One append-only audit row: a state transition on a decision
 * (proposed -> pending_approval -> approved/rejected -> executed, a
 * re-evaluation that changed the recommended action, or a manual human
 * override). `actor` mirrors operational-memory's audit_logs convention
 * ("system:decision-engine" for automatic transitions, "api_key:<id>"
 * for human-triggered ones).
 */
export const decisionHistoryEntrySchema = z.object({
  id: z.string().min(1),
  decisionId: z.string().min(1),
  tenantId: z.string().min(1),
  previousStatus: decisionStatusSchema.nullable(),
  newStatus: decisionStatusSchema,
  previousDecisionType: decisionTypeSchema.nullable(),
  newDecisionType: decisionTypeSchema,
  previousScore: z.number().int().min(0).max(100).nullable(),
  newScore: z.number().int().min(0).max(100),
  changeReason: z.string().min(1),
  actor: z.string().min(1),
  createdAt: z.string()
});
export type DecisionHistoryEntry = z.infer<typeof decisionHistoryEntrySchema>;

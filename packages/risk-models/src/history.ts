import { z } from "zod";
import { riskLevelSchema } from "./level.js";
import { riskStatusSchema } from "./status.js";

/**
 * Append-only audit trail of every re-evaluation of a risk assessment -
 * never overwritten, never deleted. This is what makes "historical
 * replay" and trend analysis possible without re-deriving anything.
 */
export const riskHistoryEntrySchema = z.object({
  id: z.string().min(1),
  riskId: z.string().min(1),
  tenantId: z.string().min(1),
  previousScore: z.number().int().min(0).max(100).nullable(),
  newScore: z.number().int().min(0).max(100),
  previousLevel: riskLevelSchema.nullable(),
  newLevel: riskLevelSchema,
  previousStatus: riskStatusSchema.nullable(),
  newStatus: riskStatusSchema,
  changeReason: z.string().min(1),
  createdAt: z.string()
});
export type RiskHistoryEntry = z.infer<typeof riskHistoryEntrySchema>;

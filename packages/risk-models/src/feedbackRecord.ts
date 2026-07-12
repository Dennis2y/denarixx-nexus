import { z } from "zod";
import { riskFeedbackTypeSchema } from "./feedback.js";

/**
 * Operator feedback on whether an assessment was correct - captured for
 * future tuning (e.g. a future trust-scoring or rule-weighting pass), not
 * consumed anywhere in Phase 4 itself.
 */
export const riskFeedbackRecordSchema = z.object({
  id: z.string().min(1),
  riskId: z.string().min(1),
  tenantId: z.string().min(1),
  apiKeyId: z.string().min(1),
  feedback: riskFeedbackTypeSchema,
  comment: z.string().max(4000).nullable(),
  createdAt: z.string()
});
export type RiskFeedbackRecord = z.infer<typeof riskFeedbackRecordSchema>;

export const riskFeedbackInputSchema = z.object({
  feedback: riskFeedbackTypeSchema,
  comment: z.string().max(4000).optional()
});
export type RiskFeedbackInput = z.infer<typeof riskFeedbackInputSchema>;

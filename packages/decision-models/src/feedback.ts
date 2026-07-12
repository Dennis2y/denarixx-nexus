import { z } from "zod";

export const DECISION_FEEDBACK_TYPES = ["effective", "ineffective", "partially_effective", "needs_review"] as const;
export type DecisionFeedbackType = (typeof DECISION_FEEDBACK_TYPES)[number];
export const decisionFeedbackTypeSchema = z.enum(DECISION_FEEDBACK_TYPES);

export const decisionFeedbackRecordSchema = z.object({
  id: z.string().min(1),
  decisionId: z.string().min(1),
  tenantId: z.string().min(1),
  apiKeyId: z.string().min(1),
  feedback: decisionFeedbackTypeSchema,
  comment: z.string().nullable(),
  createdAt: z.string()
});
export type DecisionFeedbackRecord = z.infer<typeof decisionFeedbackRecordSchema>;

export const decisionFeedbackInputSchema = z.object({
  feedback: decisionFeedbackTypeSchema,
  comment: z.string().min(1).nullable().optional()
});
export type DecisionFeedbackInput = z.infer<typeof decisionFeedbackInputSchema>;

import { z } from "zod";

export const RISK_FEEDBACK_TYPES = ["confirmed", "false_positive", "needs_review"] as const;
export type RiskFeedbackType = (typeof RISK_FEEDBACK_TYPES)[number];
export const riskFeedbackTypeSchema = z.enum(RISK_FEEDBACK_TYPES);

import { z } from "zod";

export const DECISION_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT", "CRITICAL"] as const;
export type DecisionPriority = (typeof DECISION_PRIORITIES)[number];
export const decisionPrioritySchema = z.enum(DECISION_PRIORITIES);

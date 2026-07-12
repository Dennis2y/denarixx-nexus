import { z } from "zod";

export const RISK_STATUSES = ["active", "monitoring", "resolved", "dismissed"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export const riskStatusSchema = z.enum(RISK_STATUSES);

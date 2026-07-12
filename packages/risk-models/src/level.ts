import { z } from "zod";

/**
 * Ordered from least to most severe - the numeric position in this array
 * is used elsewhere (risk-scoring) as the canonical rank when comparing
 * two levels, so the order here is load-bearing, not just documentation.
 */
export const RISK_LEVELS = ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const riskLevelSchema = z.enum(RISK_LEVELS);

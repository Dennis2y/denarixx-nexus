import type { RiskLevel } from "@denarixx/risk-models";
import { DEFAULT_CRITICALITY_MULTIPLIERS } from "@denarixx/risk-models";

/** Deterministic 0-1 time-sensitivity per risk level, in the same ascending order RISK_LEVELS itself uses. */
const RISK_LEVEL_TIME_SENSITIVITY: Record<RiskLevel, number> = {
  NONE: 0,
  LOW: 0.25,
  MEDIUM: 0.5,
  HIGH: 0.75,
  CRITICAL: 1
};

const NEUTRAL_BUSINESS_PRIORITY = DEFAULT_CRITICALITY_MULTIPLIERS.standard ?? 0.4;

export function deriveTimeSensitivity(riskLevel: RiskLevel): number {
  return RISK_LEVEL_TIME_SENSITIVITY[riskLevel];
}

/** Reuses @denarixx/risk-models' own criticality multiplier table (already 0-1) rather than inventing a second one - "standard"/"elevated"/"critical" map directly to businessPriority. */
export function deriveBusinessPriority(criticality: string | null | undefined): number {
  if (!criticality) return NEUTRAL_BUSINESS_PRIORITY;
  return DEFAULT_CRITICALITY_MULTIPLIERS[criticality] ?? NEUTRAL_BUSINESS_PRIORITY;
}

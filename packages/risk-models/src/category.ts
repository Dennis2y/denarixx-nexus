import { z } from "zod";

/**
 * Suggested/built-in categories for UI and default rule authoring - not an
 * exhaustive enum. `riskCategorySchema` deliberately accepts *any*
 * non-empty string so a tenant can define custom categories (per the
 * Phase 4 spec's "Custom tenant categories"); the constants below are a
 * convenience list, not a validation constraint.
 */
export const DEFAULT_RISK_CATEGORIES = [
  "Operational",
  "Infrastructure",
  "Safety",
  "Security",
  "Performance",
  "Reliability",
  "Availability",
  "Compliance",
  "Maintenance",
  "Environmental"
] as const;
export type DefaultRiskCategory = (typeof DEFAULT_RISK_CATEGORIES)[number];

export const riskCategorySchema = z.string().min(1).max(100);
export type RiskCategory = string;

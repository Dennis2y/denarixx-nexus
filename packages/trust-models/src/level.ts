import { z } from "zod";

/**
 * Five-level trust scale, the same cardinality as @denarixx/risk-models'
 * RISK_LEVELS but a deliberately distinct vocabulary - a trust level is
 * never a risk level. Trust is never presented as certainty: even
 * VERY_HIGH means "well-supported by evidence", not "guaranteed correct".
 */
export const TRUST_LEVELS = ["VERY_LOW", "LOW", "MODERATE", "HIGH", "VERY_HIGH"] as const;
export type TrustLevel = (typeof TRUST_LEVELS)[number];
export const trustLevelSchema = z.enum(TRUST_LEVELS);

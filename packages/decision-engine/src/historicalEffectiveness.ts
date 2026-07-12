import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";

/** Deterministic numeric mapping for averaging - never itself a learned/inferred weight. */
const FEEDBACK_EFFECTIVENESS_VALUE: Record<string, number> = {
  effective: 1,
  partially_effective: 0.5,
  needs_review: 0.5,
  ineffective: 0
};

export const NEUTRAL_HISTORICAL_EFFECTIVENESS = 0.5;

/**
 * Average historical effectiveness (0-1) of every past decision_feedback
 * record for this tenant + decisionType, joined through
 * decision_assessments (decision_feedback itself has no decisionType
 * column). Returns the neutral 0.5 when there is no feedback data yet -
 * "no fake AI": this is a plain average of real recorded feedback, never
 * an ML/LLM-inferred estimate, and it is not consumed anywhere else in
 * decision-ranking's scoring beyond this one documented factor.
 */
export async function getHistoricalEffectiveness(db: NexusDb, tenant: TenantContext, decisionType: string): Promise<number> {
  const rows = await db
    .select({ feedback: schema.decisionFeedback.feedback })
    .from(schema.decisionFeedback)
    .innerJoin(schema.decisionAssessments, eq(schema.decisionFeedback.decisionId, schema.decisionAssessments.id))
    .where(and(eq(schema.decisionFeedback.tenantId, tenant.tenantId), eq(schema.decisionAssessments.decisionType, decisionType)));

  if (rows.length === 0) return NEUTRAL_HISTORICAL_EFFECTIVENESS;

  const total = rows.reduce((sum, row) => sum + (FEEDBACK_EFFECTIVENESS_VALUE[row.feedback] ?? NEUTRAL_HISTORICAL_EFFECTIVENESS), 0);
  return total / rows.length;
}

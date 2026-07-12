import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionFeedbackInput, DecisionFeedbackRecord } from "@denarixx/decision-models";
import { toDecisionFeedbackRecord } from "./mappers.js";

/**
 * Records operator feedback on whether a decision's recommendation was
 * effective - captured for the "historical effectiveness" ranking factor
 * (see historicalEffectiveness.ts) and future tuning passes. Not
 * consumed synchronously by anything in this same call - the next
 * evaluation for this decisionType will pick it up.
 *
 * Returns null if the decision doesn't exist for this tenant.
 */
export async function recordDecisionFeedback(
  db: NexusDb,
  tenant: TenantContext,
  decisionId: string,
  apiKeyId: string,
  input: DecisionFeedbackInput
): Promise<DecisionFeedbackRecord | null> {
  const [decision] = await db
    .select({ id: schema.decisionAssessments.id })
    .from(schema.decisionAssessments)
    .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));
  if (!decision) return null;

  const [row] = await db
    .insert(schema.decisionFeedback)
    .values({
      decisionId,
      tenantId: tenant.tenantId,
      apiKeyId,
      feedback: input.feedback,
      comment: input.comment ?? null
    })
    .returning();

  return toDecisionFeedbackRecord(row!);
}

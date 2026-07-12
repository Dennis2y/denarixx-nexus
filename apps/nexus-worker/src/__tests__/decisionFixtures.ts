import { eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import { createRiskEngine } from "@denarixx/risk-engine";
import { createDecisionEngine } from "@denarixx/decision-engine";
import type { DecisionPolicyInput } from "@denarixx/decision-models";
import type { TenantContext } from "@denarixx/shared-types";
import { ingestPendingEvent } from "./fixtures.js";

/** Ingests an event and evaluates risk on it, returning the resulting risk assessment's internal id - the fixture decisionPolling's cycle tests build a pending-decision queue from. */
export async function createPendingRiskAssessment(db: NexusDb, tenantContext: TenantContext, overrides: Parameters<typeof ingestPendingEvent>[2] = {}) {
  const { eventId } = await ingestPendingEvent(db, tenantContext, overrides);
  const riskEngine = createRiskEngine(db);
  const assessments = await riskEngine.evaluateRiskForEvent(tenantContext, eventId);
  if (assessments.length === 0) {
    throw new Error("test fixture failed to produce a risk assessment - check the rule/event severity pairing");
  }
  return assessments[0]!;
}

/** A policy that unconditionally blocks every candidate decisionType - forces evaluateDecisionForRiskAssessment to throw (fewer than 2 survivors), used to test per-tenant failure isolation in the decision cycle. */
const BLOCK_EVERYTHING_POLICY: DecisionPolicyInput = {
  name: "Block everything (test fixture)",
  description: "Unconditionally blocks every candidate action - used to force a decision-engine failure in tests.",
  policyType: "custom",
  conditions: { kind: "fieldExists", fact: "risk.riskId", exists: true },
  effect: "block",
  effectParams: null,
  enabled: true,
  priority: 0
};

export async function seedBlockEverythingPolicy(db: NexusDb, tenantContext: TenantContext) {
  const decisionEngine = createDecisionEngine(db);
  await decisionEngine.createPolicy(tenantContext, BLOCK_EVERYTHING_POLICY);
}

export async function getRiskAssessmentRow(db: NexusDb, riskId: string) {
  const [row] = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.id, riskId));
  return row!;
}

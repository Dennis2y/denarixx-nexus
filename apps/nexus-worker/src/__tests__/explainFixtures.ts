import { eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import { createDecisionEngine } from "@denarixx/decision-engine";
import { DEFAULT_DECISION_POLICIES } from "@denarixx/decision-policies";
import type { TenantContext } from "@denarixx/shared-types";
import { createPendingRiskAssessment } from "./decisionFixtures.js";

/** Seeds default decision policies and evaluates a decision for a freshly-created risk assessment, returning both ids - the fixture explainPolling's cycle tests build a pending-explanation queue from. */
export async function createPendingDecisionAssessment(db: NexusDb, tenantContext: TenantContext, overrides: Parameters<typeof createPendingRiskAssessment>[2] = {}) {
  const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical", ...overrides });
  const decisionEngine = createDecisionEngine(db);
  await decisionEngine.seedDefaultPolicies(tenantContext, DEFAULT_DECISION_POLICIES);
  const decision = await decisionEngine.evaluateDecisionForRiskAssessment(tenantContext, risk.riskId);
  if (!decision) {
    throw new Error("test fixture failed to produce a decision assessment");
  }
  return { risk, decision };
}

export async function getRiskAssessmentRow(db: NexusDb, riskId: string) {
  const [row] = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.id, riskId));
  return row!;
}

export async function getDecisionAssessmentRow(db: NexusDb, decisionId: string) {
  const [row] = await db.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.id, decisionId));
  return row!;
}

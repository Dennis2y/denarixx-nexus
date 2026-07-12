import { createExplainabilityEngine } from "@denarixx/explainability-engine";
import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { createPendingRiskAssessment } from "./decisionFixtures.js";
import { createPendingDecisionAssessment } from "./explainFixtures.js";

/** Creates a risk assessment and generates its explanation - the fixture trustPolling's cycle tests build a pending-trust queue from (explainedAt set, trustedAt still null). */
export async function createExplainedRiskAssessment(
  db: NexusDb,
  tenantContext: TenantContext,
  overrides: Parameters<typeof createPendingRiskAssessment>[2] = {}
) {
  const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical", ...overrides });
  const explainabilityEngine = createExplainabilityEngine(db);
  const report = await explainabilityEngine.generateExplanationForRiskAssessment(tenantContext, risk.riskId);
  if (!report) {
    throw new Error("test fixture failed to produce an explanation for the risk assessment");
  }
  return risk;
}

/** Creates a decision assessment (and its underlying risk assessment) and generates the decision's explanation - the fixture trustPolling's cycle tests build a pending-trust queue from. */
export async function createExplainedDecisionAssessment(
  db: NexusDb,
  tenantContext: TenantContext,
  overrides: Parameters<typeof createPendingRiskAssessment>[2] = {}
) {
  const { risk, decision } = await createPendingDecisionAssessment(db, tenantContext, overrides);
  const explainabilityEngine = createExplainabilityEngine(db);
  const report = await explainabilityEngine.generateExplanationForDecisionAssessment(tenantContext, decision.decisionId);
  if (!report) {
    throw new Error("test fixture failed to produce an explanation for the decision assessment");
  }
  return { risk, decision };
}

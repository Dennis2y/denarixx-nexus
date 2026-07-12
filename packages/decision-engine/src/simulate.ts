import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionSimulateInput, DecisionSimulationResult } from "@denarixx/decision-models";
import { getRiskAssessment } from "@denarixx/risk-engine";
import { simulateDecision } from "@denarixx/decision-simulator";
import { toDecisionSimulationResult } from "./mappers.js";

/**
 * Runs a deterministic what-if simulation for an arbitrary
 * (riskAssessmentId, decisionType) pair and persists the result -
 * powers POST /api/v1/decision/simulate. Returns null when the risk
 * assessment does not exist for this tenant.
 */
export async function simulateAndPersistDecision(
  db: NexusDb,
  tenant: TenantContext,
  input: DecisionSimulateInput
): Promise<DecisionSimulationResult | null> {
  const riskAssessment = await getRiskAssessment(db, tenant, input.riskAssessmentId);
  if (!riskAssessment) return null;

  const outcome = simulateDecision(
    {
      riskId: riskAssessment.riskId,
      systemId: riskAssessment.systemId,
      riskType: riskAssessment.riskType,
      riskLevel: riskAssessment.riskLevel,
      riskScore: riskAssessment.riskScore
    },
    input.decisionType,
    { decisionId: input.decisionId ?? null }
  );

  const [row] = await db
    .insert(schema.decisionSimulations)
    .values({
      tenantId: tenant.tenantId,
      decisionId: outcome.decisionId,
      riskAssessmentId: outcome.riskAssessmentId,
      decisionType: outcome.decisionType,
      expectedOutcome: outcome.expectedOutcome,
      estimatedRiskReduction: outcome.estimatedRiskReduction,
      estimatedOperationalImpact: outcome.estimatedOperationalImpact,
      assumptions: outcome.assumptions
    })
    .returning();

  return toDecisionSimulationResult(row!);
}

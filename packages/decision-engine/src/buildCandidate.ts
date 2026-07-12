import type { RiskAssessment } from "@denarixx/risk-models";
import { evaluatePolicies, type PolicyEvaluationContext, type PolicyEvaluationOutcome } from "@denarixx/decision-policies";
import type { DecisionPolicyDefinition } from "@denarixx/decision-models";
import { getDecisionTypeProfile, type RankingCandidate } from "@denarixx/decision-ranking";
import { getHistoricalEffectiveness } from "./historicalEffectiveness.js";
import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";

export interface BuiltCandidate {
  candidate: RankingCandidate;
  policyOutcome: PolicyEvaluationOutcome;
}

/** Clamp any number into [0, 1]. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Deterministic, template-based description - never fabricated per instance. */
function describeCandidate(decisionType: string, riskAssessment: RiskAssessment): string {
  return `${decisionType} for ${riskAssessment.systemId} in response to ${riskAssessment.riskType} (${riskAssessment.riskLevel} risk).`;
}

/**
 * Builds one full RankingCandidate for a single decisionType: looks up
 * its deterministic effectiveness profile, runs the tenant's decision
 * policies against it, and combines the profile's baseConfidence with
 * this specific risk assessment's own confidence (both already
 * deterministic 0-1 numbers - clamped product, never an inference).
 * Returns both the candidate and the raw policy outcome so the caller
 * can decide whether to keep it (block) or use its requiredApprovals/
 * priorityDelta.
 */
export async function buildCandidate(
  db: NexusDb,
  tenant: TenantContext,
  decisionType: string,
  riskAssessment: RiskAssessment,
  policies: DecisionPolicyDefinition[],
  policyContext: Omit<PolicyEvaluationContext, "decisionType">
): Promise<BuiltCandidate> {
  const profile = getDecisionTypeProfile(decisionType);
  const policyOutcome = evaluatePolicies(policies, { ...policyContext, decisionType });
  const historicalEffectiveness = await getHistoricalEffectiveness(db, tenant, decisionType);

  const candidate: RankingCandidate = {
    decisionType,
    description: describeCandidate(decisionType, riskAssessment),
    pros: profile.pros,
    cons: profile.cons,
    estimatedCost: profile.estimatedCost,
    estimatedBenefit: profile.estimatedBenefit,
    estimatedRiskReduction: profile.estimatedRiskReduction,
    operationalImpact: profile.operationalImpact,
    estimatedDowntimeMinutes: profile.estimatedDowntimeMinutes,
    confidence: clamp01(profile.baseConfidence * riskAssessment.confidence),
    historicalEffectiveness,
    policyCompliant: policyOutcome.requiredApprovals.length === 0,
    requiredApprovals: policyOutcome.requiredApprovals
  };

  return { candidate, policyOutcome };
}

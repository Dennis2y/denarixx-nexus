import type { RiskAssessment, RiskLevel } from "@denarixx/risk-models";
import { DEFAULT_RISK_LEVEL_THRESHOLDS } from "@denarixx/risk-models";
import { scoreToRiskLevel } from "@denarixx/risk-scoring";
import { getDecisionTypeProfile } from "@denarixx/decision-ranking";
import { describeDowntime, describeMagnitude } from "./describe.js";

/** The subset of a RiskAssessment a simulation actually needs - keeps the simulator decoupled from the full assessment shape. */
export type SimulationRiskInput = Pick<RiskAssessment, "systemId" | "riskType" | "riskLevel" | "riskScore">;

export interface SimulationOutcome {
  riskAssessmentId: string;
  decisionId: string | null;
  decisionType: string;
  expectedOutcome: string;
  estimatedRiskReduction: number;
  estimatedOperationalImpact: string;
  assumptions: string[];
  /** Not part of the persisted DecisionSimulationResult schema - exposed for reasoning traces / trade-off analysis / tests that want the raw projected numbers without re-parsing expectedOutcome's prose. */
  projectedRiskScore: number;
  projectedRiskLevel: RiskLevel;
}

const BASE_ASSUMPTIONS = [
  "Estimates are derived from a fixed, per-decision-type effectiveness profile, not a live measurement of this specific system.",
  "Assumes the action is executed promptly, before the underlying risk condition changes materially.",
  "Does not account for policy-driven constraints such as required approvals or maintenance windows - see the Decision Policy Engine's evaluation for those."
] as const;

const DECISION_TYPE_ASSUMPTIONS: Record<string, string> = {
  Shutdown: "Assumes a full service outage is acceptable for the duration of the shutdown.",
  Restart: "Assumes the underlying condition is transient and will not recur immediately after restart.",
  Isolate: "Assumes the system can be isolated without breaking dependent systems that are not already accounted for.",
  Quarantine: "Assumes quarantined capacity is not needed elsewhere during the quarantine period.",
  Replace: "Assumes a replacement component or capacity is available without material delay.",
  Repair: "Assumes the fault is repairable without specialized parts or vendor involvement not already on hand.",
  Ignore: "Assumes the risk will not escalate further while unaddressed."
};

/**
 * Deterministic what-if simulation: given a risk assessment and a
 * candidate decisionType, projects the risk score/level after the action
 * (using the same effectiveness profile @denarixx/decision-ranking uses
 * to build candidate options, so a simulation and an actual ranked
 * option for the same decisionType are always consistent with each
 * other), and produces template-based expectedOutcome/
 * estimatedOperationalImpact prose plus a fixed assumptions list.
 * Never reads the real clock or any random source - re-running with the
 * same inputs always returns the exact same result.
 */
export function simulateDecision(
  riskAssessment: SimulationRiskInput & { riskId: string },
  decisionType: string,
  options: { decisionId?: string | null } = {}
): SimulationOutcome {
  const profile = getDecisionTypeProfile(decisionType);

  const projectedRiskScore = Math.min(
    100,
    Math.max(0, Math.round(riskAssessment.riskScore * (1 - profile.estimatedRiskReduction)))
  );
  const projectedRiskLevel = scoreToRiskLevel(projectedRiskScore, DEFAULT_RISK_LEVEL_THRESHOLDS);

  const impactWord = describeMagnitude(profile.operationalImpact);
  const downtimeDescription = describeDowntime(profile.estimatedDowntimeMinutes);

  const expectedOutcome =
    projectedRiskScore === riskAssessment.riskScore
      ? `If ${decisionType} is taken for ${riskAssessment.systemId}, the risk score is expected to remain at ${riskAssessment.riskScore} (${riskAssessment.riskLevel}).`
      : `If ${decisionType} is taken for ${riskAssessment.systemId}, the risk is expected to move from ${riskAssessment.riskLevel} (${riskAssessment.riskScore}) to ${projectedRiskLevel} (${projectedRiskScore}).`;

  const estimatedOperationalImpact = `Taking ${decisionType} on ${riskAssessment.systemId} is expected to cause ${impactWord} operational disruption, with ${downtimeDescription}.`;

  const assumptions: string[] = [...BASE_ASSUMPTIONS];
  const extra = DECISION_TYPE_ASSUMPTIONS[decisionType];
  if (extra) assumptions.push(extra);

  return {
    riskAssessmentId: riskAssessment.riskId,
    decisionId: options.decisionId ?? null,
    decisionType,
    expectedOutcome,
    estimatedRiskReduction: profile.estimatedRiskReduction,
    estimatedOperationalImpact,
    assumptions,
    projectedRiskScore,
    projectedRiskLevel
  };
}

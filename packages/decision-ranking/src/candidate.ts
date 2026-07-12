import type { ApprovalRequirement } from "@denarixx/decision-models";

/**
 * The numeric inputs decision-ranking needs for one candidate option.
 * decision-engine builds one of these per candidate (typically seeded
 * from getDecisionTypeProfile, then adjusted by decision-policies'
 * evaluation outcome and any historical-effectiveness lookup) before
 * calling rankCandidates.
 */
export interface RankingCandidate {
  decisionType: string;
  description: string;
  pros: string[];
  cons: string[];
  /** 0-1, relative implementation/resource cost. */
  estimatedCost: number;
  /** 0-1, relative expected benefit. */
  estimatedBenefit: number;
  /** 0-1, relative expected reduction in the underlying risk. */
  estimatedRiskReduction: number;
  /** 0-1, how operationally disruptive taking this action is (0 = none, 1 = maximal). */
  operationalImpact: number;
  /** Estimated downtime in whole minutes, >= 0. */
  estimatedDowntimeMinutes: number;
  /** 0-1, deterministic confidence this option's estimates are accurate for this specific risk assessment. */
  confidence: number;
  /** 0-1, average effectiveness of this decisionType historically for this tenant (0.5 = neutral / no data). */
  historicalEffectiveness: number;
  /** Whether this option is currently policy-compliant (no unresolved required approvals blocking it outright). */
  policyCompliant: boolean;
  requiredApprovals: ApprovalRequirement[];
}

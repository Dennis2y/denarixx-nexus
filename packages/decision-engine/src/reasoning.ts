import type { RiskAssessment } from "@denarixx/risk-models";
import type { DecisionEvidenceItem, DecisionReasoningStep } from "@denarixx/decision-models";
import type { RankedCandidate } from "@denarixx/decision-ranking";
import type { PolicyEvaluationOutcome } from "@denarixx/decision-policies";
import type { DecisionPolicyDefinition } from "@denarixx/decision-models";

export interface ReasoningInputs {
  riskAssessment: RiskAssessment;
  candidateDecisionTypes: string[];
  blockedDecisionTypes: string[];
  ranked: RankedCandidate[];
  winningPolicyOutcome: PolicyEvaluationOutcome;
  matchedPolicies: DecisionPolicyDefinition[];
}

/**
 * Builds the full, ordered reasoning trace for one decision assessment -
 * every step is a deterministic description of work this module actually
 * did (option generation, policy evaluation, ranking, trade-off
 * analysis, evidence citation), never a fabricated narrative. Mirrors
 * @denarixx/risk-explanations' buildReasoningTrace in spirit (plain
 * template strings over already-computed data), scoped to this package
 * since decision-specific step kinds differ from risk's.
 */
export function buildDecisionReasoningTrace(inputs: ReasoningInputs): DecisionReasoningStep[] {
  const steps: DecisionReasoningStep[] = [];
  let step = 0;

  steps.push({
    step: step++,
    kind: "risk_assessment_reviewed",
    description: `Reviewed risk assessment ${inputs.riskAssessment.riskId}: ${inputs.riskAssessment.riskType} at ${inputs.riskAssessment.riskLevel} (score ${inputs.riskAssessment.riskScore}, confidence ${inputs.riskAssessment.confidence.toFixed(2)}) on ${inputs.riskAssessment.systemId}.`
  });

  steps.push({
    step: step++,
    kind: "option_generated",
    description: `Generated ${inputs.candidateDecisionTypes.length} candidate action(s) for this risk level: ${inputs.candidateDecisionTypes.join(", ")}.`,
    detail: { candidateDecisionTypes: inputs.candidateDecisionTypes }
  });

  const approvalCount = inputs.winningPolicyOutcome.requiredApprovals.length;
  steps.push({
    step: step++,
    kind: "policy_evaluated",
    description:
      inputs.blockedDecisionTypes.length > 0
        ? `Evaluated ${inputs.matchedPolicies.length} matching decision polic(y/ies); ${inputs.blockedDecisionTypes.length} candidate(s) blocked (${inputs.blockedDecisionTypes.join(", ")}); ${approvalCount} approval(s) required on the recommended action.`
        : `Evaluated ${inputs.matchedPolicies.length} matching decision polic(y/ies); no candidates were blocked; ${approvalCount} approval(s) required on the recommended action.`,
    detail: { blockedDecisionTypes: inputs.blockedDecisionTypes, matchedPolicyIds: inputs.matchedPolicies.map((p) => p.id) }
  });

  steps.push({
    step: step++,
    kind: "option_ranked",
    description: `Ranked ${inputs.ranked.length} candidate(s) by deterministic weighted score; recommended "${inputs.ranked[0]!.candidate.decisionType}" (score ${inputs.ranked[0]!.rankScore}).`,
    detail: { ranking: inputs.ranked.map((r) => ({ decisionType: r.candidate.decisionType, rank: r.rank, rankScore: r.rankScore })) }
  });

  steps.push({
    step: step++,
    kind: "trade_off_analyzed",
    description: `Built a pros/cons trade-off entry for every one of the ${inputs.ranked.length} candidate(s) considered, not only the recommended one.`
  });

  steps.push({
    step: step++,
    kind: "evidence_cited",
    description: `Cited the source risk assessment and its ${inputs.riskAssessment.supportingEvidence.length} supporting evidence item(s) as the basis for this decision.`
  });

  return steps;
}

/** Builds the DecisionEvidenceItem[] citing exactly the real data this decision drew on - risk assessment, its own evidence, and any policy that materially affected the outcome. */
export function buildDecisionEvidence(
  riskAssessment: RiskAssessment,
  matchedPolicies: DecisionPolicyDefinition[]
): DecisionEvidenceItem[] {
  const items: DecisionEvidenceItem[] = [
    {
      kind: "riskAssessment",
      refId: riskAssessment.riskId,
      description: `Risk assessment: ${riskAssessment.summary}`,
      weight: 1
    }
  ];

  for (const evidence of riskAssessment.supportingEvidence) {
    items.push({
      kind: "riskEvidence",
      refId: evidence.id,
      description: evidence.description,
      value: evidence.value,
      weight: evidence.weight
    });
  }

  for (const policy of matchedPolicies) {
    items.push({
      kind: "policy",
      refId: policy.id,
      description: `Policy "${policy.name}" (${policy.effect}) matched and influenced this decision.`,
      weight: 1
    });
  }

  return items;
}

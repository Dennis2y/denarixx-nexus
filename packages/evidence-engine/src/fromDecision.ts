import type { DecisionAssessment, DecisionEvidenceKind } from "@denarixx/decision-models";
import type { EvidenceLink, EvidenceSourceType } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/** Maps decision-models' six DecisionEvidenceKind values onto the seven canonical EvidenceSourceType values. */
const DECISION_EVIDENCE_KIND_TO_SOURCE_TYPE: Record<DecisionEvidenceKind, EvidenceSourceType> = {
  riskAssessment: "risk_assessment",
  // A cited RiskEvidenceItem is itself rooted in the risk assessment's own evidence collection -
  // represented as a risk_assessment-sourced citation (refId is the RiskEvidenceItem's own id, not the
  // risk assessment id, so it stays independently resolvable against risk.supportingEvidence).
  riskEvidence: "risk_assessment",
  event: "event",
  correlation: "correlation_group",
  policy: "decision_policy",
  historicalDecision: "historical_decision"
};

/**
 * Every citation a decision assessment already carries, re-projected as
 * EvidenceLink rows - plus one link citing the decision assessment
 * itself. Nothing is computed here: every field is copied verbatim from
 * decision.supportingEvidence, which decision-engine already populated.
 */
export function buildEvidenceFromDecisionAssessment(
  decision: DecisionAssessment,
  now: string,
  includeSelfCitation = false
): EvidenceLink[] {
  const links: EvidenceLink[] = [];

  if (includeSelfCitation) {
    links.push({
      id: evidenceLinkId("historical_decision", decision.decisionId),
      sourceType: "historical_decision",
      sourceId: decision.decisionId,
      description: `Decision assessment ${decision.decisionId}: recommended ${decision.decisionType} (score ${decision.decisionScore}).`,
      value: { decisionType: decision.decisionType, decisionScore: decision.decisionScore, priority: decision.priority },
      capturedAt: now
    });
  }

  for (const item of decision.supportingEvidence) {
    links.push({
      id: evidenceLinkId(DECISION_EVIDENCE_KIND_TO_SOURCE_TYPE[item.kind], item.refId),
      sourceType: DECISION_EVIDENCE_KIND_TO_SOURCE_TYPE[item.kind],
      sourceId: item.refId,
      description: item.description,
      value: item.value ?? null,
      capturedAt: now
    });
  }

  return links;
}

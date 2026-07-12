import type { RiskAssessment, RiskEvidenceKind } from "@denarixx/risk-models";
import type { EvidenceLink, EvidenceSourceType } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/** Maps risk-models' five RiskEvidenceKind values onto the seven canonical EvidenceSourceType values. */
const RISK_EVIDENCE_KIND_TO_SOURCE_TYPE: Record<RiskEvidenceKind, EvidenceSourceType> = {
  event: "event",
  timeline: "timeline",
  correlation: "correlation_group",
  sensorValue: "event",
  previousIncident: "risk_assessment"
};

/**
 * Every citation a risk assessment already carries, re-projected as
 * EvidenceLink rows - plus one link citing the risk assessment itself
 * (used when explaining a decision that reviewed this risk). Nothing is
 * computed here: every field is copied verbatim from
 * risk.supportingEvidence, which risk-engine already populated and
 * required to be non-empty.
 */
export function buildEvidenceFromRiskAssessment(risk: RiskAssessment, now: string, includeSelfCitation = false): EvidenceLink[] {
  const links: EvidenceLink[] = [];

  if (includeSelfCitation) {
    links.push({
      id: evidenceLinkId("risk_assessment", risk.riskId),
      sourceType: "risk_assessment",
      sourceId: risk.riskId,
      description: `Risk assessment ${risk.riskId}: ${risk.summary}`,
      value: { riskLevel: risk.riskLevel, riskScore: risk.riskScore, confidence: risk.confidence },
      capturedAt: now
    });
  }

  for (const item of risk.supportingEvidence) {
    links.push({
      id: evidenceLinkId(RISK_EVIDENCE_KIND_TO_SOURCE_TYPE[item.kind], item.refId),
      sourceType: RISK_EVIDENCE_KIND_TO_SOURCE_TYPE[item.kind],
      sourceId: item.refId,
      description: item.description,
      value: item.value ?? null,
      capturedAt: item.createdAt
    });
  }

  return links;
}

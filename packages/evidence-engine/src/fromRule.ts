import type { RiskRuleDefinition } from "@denarixx/risk-models";
import type { EvidenceLink } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/** One citation of the risk rule definition that matched, if it could be resolved (rules can be deleted after the fact). */
export function buildEvidenceFromRiskRule(rule: RiskRuleDefinition, now: string): EvidenceLink {
  return {
    id: evidenceLinkId("risk_rule", rule.id),
    sourceType: "risk_rule",
    sourceId: rule.id,
    description: `Risk rule "${rule.name}" (${rule.riskType}, ${rule.category}, window ${rule.windowMinutes}m).`,
    value: { riskType: rule.riskType, category: rule.category, baseRiskLevel: rule.baseRiskLevel },
    capturedAt: now
  };
}

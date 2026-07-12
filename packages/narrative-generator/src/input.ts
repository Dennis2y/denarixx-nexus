import type { RiskAssessment } from "@denarixx/risk-models";
import type { DecisionAssessment } from "@denarixx/decision-models";
import type { ReasoningStep, RuleMatch, PolicyMatch, EvidenceLink } from "@denarixx/explanation-models";

/**
 * Everything the narrative generator needs - all of it already computed
 * by @denarixx/reasoning-engine and @denarixx/evidence-engine. Every
 * narrative is a fixed template filled with these concrete fields; there
 * is no free-text generation anywhere in this package, so the same input
 * always produces the exact same five strings.
 */
export interface NarrativeInput {
  risk: RiskAssessment;
  decision: DecisionAssessment | null;
  reasoningChain: ReasoningStep[];
  ruleMatches: RuleMatch[];
  policyMatches: PolicyMatch[];
  evidenceLinks: EvidenceLink[];
  confidence: number;
  evidenceCompleteness: number;
  generatorVersion: string;
}

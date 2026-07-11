import type { RiskRuleDefinition, RiskEvidenceItem } from "@denarixx/risk-models";
import type { ConditionTraceNode } from "@denarixx/risk-rules";
import type { RiskScoringResult } from "@denarixx/risk-scoring";

/**
 * Everything the explanation layer needs - all of it already produced by
 * risk-rules (the condition trace) and risk-scoring (the factor
 * breakdown) elsewhere in the pipeline. This package only arranges
 * already-computed, already-true facts into a structured trace and a
 * template-filled summary/recommendation; it never computes a new
 * judgment of its own and never calls an LLM.
 */
export interface ExplanationInput {
  rule: RiskRuleDefinition;
  conditionTrace: ConditionTraceNode;
  scoring: RiskScoringResult;
  evidence: RiskEvidenceItem[];
  systemId: string;
  entityId: string | null;
  mergedGroupNote?: string;
}

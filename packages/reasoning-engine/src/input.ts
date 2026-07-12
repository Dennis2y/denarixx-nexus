import type { RiskAssessment, RiskRuleDefinition } from "@denarixx/risk-models";
import type { DecisionAssessment, DecisionPolicyDefinition } from "@denarixx/decision-models";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary } from "@denarixx/incident-intelligence";

/**
 * Everything the reasoning engine needs to build one subject's reasoning
 * chain - every field is already-computed data gathered elsewhere in the
 * pipeline (@denarixx/risk-engine, @denarixx/decision-engine,
 * @denarixx/incident-intelligence, @denarixx/operational-memory). This
 * package never queries a database or calls another engine itself; it
 * only arranges what the orchestrator (@denarixx/explainability-engine)
 * hands it into an ordered, typed chain. `decision`/`matchedPolicies` are
 * null/empty when explaining a risk assessment that has no decision yet.
 */
export interface ReasoningInput {
  risk: RiskAssessment;
  matchedRule: RiskRuleDefinition | null;
  correlationGroup: CorrelationGroupSummary | null;
  timelineEvents: StoredEvent[];
  decision: DecisionAssessment | null;
  matchedPolicies: DecisionPolicyDefinition[];
  now: string;
}

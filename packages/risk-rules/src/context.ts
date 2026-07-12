import type { StoredEvent } from "@denarixx/operational-memory";

/**
 * Everything a rule's condition tree is allowed to see, gathered by
 * @denarixx/risk-engine before evaluation - risk-rules itself never
 * touches a database or does I/O, it only interprets already-fetched
 * data. This keeps the rule interpreter pure and trivially unit-testable.
 *
 * `groupEvents` is the full set of events in scope for this rule's own
 * `windowMinutes` (see RiskRuleDefinition) - it always includes `event`
 * itself, so `groupEvents.length` is what `correlationSizeAtLeast`
 * compares against, and `fieldVariance` looks for disagreement across it.
 */
export interface RuleSystemContext {
  systemId: string;
  criticality: string;
}

export interface RuleEvaluationContext {
  event: StoredEvent;
  groupEvents: StoredEvent[];
  system: RuleSystemContext | null;
}

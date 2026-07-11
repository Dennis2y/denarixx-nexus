import type { NexusSeverity } from "@denarixx/event-schema";

/**
 * Every raw, already-measured number this package needs to compute a
 * score - risk-scoring itself never queries a database or does I/O; that
 * gathering is @denarixx/risk-engine's job. Keeping this a plain data
 * struct is what makes the scoring formula pure and unit-testable without
 * a database.
 *
 * `now`/`occurredAt` are both passed in (rather than this package calling
 * `Date.now()` internally) so time-decay is exactly reproducible in tests
 * and in historical replay.
 */
export interface RiskScoringInputs {
  severity: NexusSeverity;
  /** How many similar events (e.g. same eventType+systemId) occurred within the rule's lookback window, including this one. */
  frequencyCount: number;
  /** How many times this exact riskType has recurred for this system/entity historically (distinct prior risk assessments). */
  recurrenceCount: number;
  /** ISO timestamp of the triggering event. */
  occurredAt: string;
  /** ISO timestamp evaluation is being performed "as of" - injected for determinism. */
  now: string;
  /** Number of events in the correlation group this assessment is based on (0 if uncorrelated). */
  correlationGroupSize: number;
  /** Reliability score (0-1) of every piece of cited evidence. */
  evidenceReliabilities: number[];
  /** The system's own criticality label (see systems.criticality); looked up in criticalityMultipliers. */
  systemCriticality: string;
  criticalityMultipliers: Record<string, number>;
  /** Total number of past risk assessments (any status) of this riskType for this system/entity, ever. */
  historicalOccurrenceCount: number;
  /** Number of other currently-active risk assessments overlapping this system/entity. */
  activeIncidentOverlapCount: number;
}

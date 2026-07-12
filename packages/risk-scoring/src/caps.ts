/**
 * Normalization caps for count-based factors: the count at which a
 * factor's normalized value reaches 1.0 (see normalizeCount). These are
 * fixed, documented constants rather than part of RiskTenantConfig in
 * Phase 4 - see docs/architecture.md for this scoped-down decision and
 * what tenant-configurable caps would need.
 */
export const RISK_SCORING_CAPS = {
  frequency: 10,
  recurrence: 5,
  correlationGroupSize: 8,
  historicalOccurrence: 10,
  activeIncidentOverlap: 5
} as const;

/** Half-life for the time-decay factor - a 6-hour-old event has decayed to half weight. */
export const DEFAULT_TIME_DECAY_HALF_LIFE_MINUTES = 360;

/** Minimum evidence count for the confidence formula to reach its quantity ceiling. */
export const MIN_EVIDENCE_FOR_FULL_CONFIDENCE = 3;

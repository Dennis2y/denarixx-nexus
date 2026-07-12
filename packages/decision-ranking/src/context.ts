import type { DecisionRankingWeights, DecisionTenantPreferences } from "@denarixx/decision-models";

/** Downtime beyond this many minutes is treated as maximally bad (goodness floor of 0) when normalizing the estimatedDowntime factor. */
export const DEFAULT_MAX_DOWNTIME_MINUTES = 240;

/** Neutral tenant preference applied when a decisionType has no explicit entry in RankingContext.preferences. */
export const NEUTRAL_TENANT_PREFERENCE = 0.5;

/**
 * Everything rankCandidates needs beyond the per-candidate numbers -
 * tenant-configurable weights/preferences, plus the two factors that are
 * constant across every candidate for a single risk assessment
 * (businessPriority, timeSensitivity - both derived by decision-engine
 * from the risk assessment itself, e.g. from riskLevel/system
 * criticality). Because these two are constant per ranking pass they
 * contribute equally to every candidate's absolute score and do not
 * change relative ranking order among candidates - by design, since nothing
 * about "how urgent this risk is" differs between one candidate action and
 * another for the same risk.
 */
export interface RankingContext {
  weights: DecisionRankingWeights;
  preferences: DecisionTenantPreferences;
  /** 0-1, how business-critical the affected system/entity is. */
  businessPriority: number;
  /** 0-1, how time-sensitive resolving this risk is. */
  timeSensitivity: number;
  /** Defaults to DEFAULT_MAX_DOWNTIME_MINUTES. */
  maxDowntimeMinutes?: number;
}

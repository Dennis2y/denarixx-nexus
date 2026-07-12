import type { EvidenceSourceType } from "@denarixx/explanation-models";

/**
 * Deterministic baseline reliability (0-1) per evidence source type - the
 * same "static, documented, no ML" convention @denarixx/risk-models'
 * DEFAULT_CRITICALITY_MULTIPLIERS established for risk scoring.
 * @denarixx/source-reliability combines this baseline with per-subject
 * agreement/match signals (e.g. rule/policy `matched`); it never learns or
 * mutates this table itself.
 *
 * Rationale for each tier:
 * - `event`/`risk_assessment`/`decision_policy`: already-persisted,
 *   already-validated system records - highest reliability.
 * - `risk_rule`/`historical_decision`: deterministic rule/config
 *   definitions and past decisions - high but one step removed from raw
 *   observation.
 * - `correlation_group`/`timeline`: derived groupings over other evidence
 *   - reliable but structurally aggregate, so scored slightly lower.
 */
export const SOURCE_RELIABILITY_PROFILE: Record<EvidenceSourceType, number> = {
  event: 0.95,
  risk_assessment: 0.9,
  decision_policy: 0.9,
  risk_rule: 0.85,
  historical_decision: 0.8,
  correlation_group: 0.75,
  timeline: 0.7
};

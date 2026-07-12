import type { TrustFactor } from "@denarixx/trust-models";

/**
 * Exactly one already-computed TrustFactor per dimension -
 * @denarixx/trust-engine assembles this directly from
 * @denarixx/evidence-quality, @denarixx/source-reliability, and
 * @denarixx/conflict-analysis's outputs. A structured object (rather than
 * a loose `TrustFactor[]`) so a missing dimension is a compile error, not
 * a runtime gap - trust-scoring itself never queries a database or
 * recomputes a factor; that gathering is every named package's own job.
 */
export interface TrustFactorSet {
  evidenceQuantity: TrustFactor;
  sourceReliability: TrustFactor;
  agreement: TrustFactor;
  freshness: TrustFactor;
  conflictPenalty: TrustFactor;
}

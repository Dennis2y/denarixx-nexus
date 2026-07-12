import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustConflict } from "@denarixx/trust-models";
import { timeDecayFactor } from "../normalize.js";

/** Below this decayed-freshness value, a single evidence link is flagged stale. */
const STALE_THRESHOLD = 0.25;

/**
 * stale_evidence: an individual evidence link whose age (relative to
 * `now`, at the tenant's configured half-life) has decayed past the
 * freshness threshold - the same exponential time-decay shape
 * @denarixx/risk-scoring's timeDecay factor already established, applied
 * per-link rather than to a single triggering event.
 */
export function detectStaleEvidence(evidenceLinks: EvidenceLink[], now: string, freshnessHalfLifeMinutes: number): TrustConflict[] {
  return evidenceLinks
    .filter((link) => timeDecayFactor(link.capturedAt, now, freshnessHalfLifeMinutes) < STALE_THRESHOLD)
    .map((link) => ({
      id: `stale_evidence:${link.id}`,
      type: "stale_evidence" as const,
      severity: "minor" as const,
      description: `Evidence "${link.description}" (captured ${link.capturedAt}) has decayed past the freshness threshold.`,
      sourceIds: [link.id],
      detectedAt: now
    }));
}

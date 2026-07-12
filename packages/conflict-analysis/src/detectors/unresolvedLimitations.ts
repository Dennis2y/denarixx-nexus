import type { TrustConflict } from "@denarixx/trust-models";

/**
 * unresolved_limitation: a direct, one-to-one re-projection of the
 * subject's own ExplainabilityReport.limitations entries (Phase 6) - a
 * limitation Explainability already flagged as a known gap, never
 * invented or re-derived here.
 */
export function detectUnresolvedLimitations(limitations: string[], now: string): TrustConflict[] {
  return limitations.map((limitation, index) => ({
    id: `unresolved_limitation:${index}`,
    type: "unresolved_limitation" as const,
    severity: "minor" as const,
    description: limitation,
    sourceIds: [],
    detectedAt: now
  }));
}

import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustConflict } from "@denarixx/trust-models";

/**
 * missing_evidence: the subject has no evidence citations at all - the
 * total-absence extreme case, distinct from @denarixx/evidence-quality's
 * diminishing-returns scoring of *how much* evidence exists.
 */
export function detectMissingEvidence(evidenceLinks: EvidenceLink[], now: string): TrustConflict[] {
  if (evidenceLinks.length > 0) return [];
  return [
    {
      id: "missing_evidence:none",
      type: "missing_evidence",
      severity: "major",
      description: "No evidence links are cited for this assessment.",
      sourceIds: [],
      detectedAt: now
    }
  ];
}

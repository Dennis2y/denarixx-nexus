import type { EvidenceSourceType } from "@denarixx/explanation-models";

/**
 * Stable, deterministic evidence link ids - never random. The same
 * (sourceType, sourceId) pair always produces the same id, which is what
 * lets dedupeEvidenceLinks and validateEvidenceGrounding work by simple
 * equality, and lets re-generating an explanation for the same subject
 * at the same point in time produce byte-identical evidence link ids.
 */
export function evidenceLinkId(sourceType: EvidenceSourceType, sourceId: string): string {
  return `${sourceType}:${sourceId}`;
}

import type { EvidenceLink } from "@denarixx/explanation-models";

/** Stable de-duplication by id (first occurrence wins) - multiple builders can independently cite the same underlying fact (e.g. an event cited both by risk evidence and by a timeline window), and only one EvidenceLink row should exist per unique (sourceType, sourceId) pair. */
export function dedupeEvidenceLinks(links: EvidenceLink[]): EvidenceLink[] {
  const seen = new Set<string>();
  const result: EvidenceLink[] = [];
  for (const link of links) {
    if (seen.has(link.id)) continue;
    seen.add(link.id);
    result.push(link);
  }
  return result;
}

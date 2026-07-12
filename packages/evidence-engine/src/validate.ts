import type { EvidenceLink, EvidenceSourceType } from "@denarixx/explanation-models";

export class EvidenceIntegrityError extends Error {
  constructor(public readonly danglingLinks: EvidenceLink[]) {
    super(
      `${danglingLinks.length} evidence link(s) reference information that does not exist: ` +
        danglingLinks.map((l) => `${l.sourceType}:${l.sourceId}`).join(", ")
    );
    this.name = "EvidenceIntegrityError";
  }
}

export type KnownSourceIds = Partial<Record<EvidenceSourceType, ReadonlySet<string>>>;

/**
 * Enforces the Phase 6 spec's hard rule: "No explanation may reference
 * information that does not exist." Every EvidenceLink's (sourceType,
 * sourceId) must resolve against a known-ids index the orchestrator
 * builds directly from the real context objects it gathered (the actual
 * risk assessment, decision assessment, events, correlation group,
 * rule, and policies) - never against the evidence links themselves.
 * Throws EvidenceIntegrityError (rather than silently dropping) so a
 * grounding bug in an upstream builder is loud, not swallowed.
 */
export function validateEvidenceGrounding(links: EvidenceLink[], knownIds: KnownSourceIds): void {
  const dangling = links.filter((link) => !knownIds[link.sourceType]?.has(link.sourceId));
  if (dangling.length > 0) {
    throw new EvidenceIntegrityError(dangling);
  }
}

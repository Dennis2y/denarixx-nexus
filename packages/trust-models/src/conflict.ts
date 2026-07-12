import { z } from "zod";

/**
 * The five kinds of trust-relevant conflict/gap @denarixx/conflict-analysis
 * detects, all derived from data the pipeline already produces (evidence
 * links and limitations from @denarixx/explainability-engine, evidence
 * source types from @denarixx/explanation-models) - nothing here is a new
 * upstream signal, only a re-projection of already-computed facts, the
 * same convention Phase 6's evidence-engine established for evidence
 * links themselves.
 */
export const TRUST_CONFLICT_TYPES = [
  "evidence_contradiction",
  "missing_evidence",
  "stale_evidence",
  "source_disagreement",
  "unresolved_limitation"
] as const;
export type TrustConflictType = (typeof TRUST_CONFLICT_TYPES)[number];
export const trustConflictTypeSchema = z.enum(TRUST_CONFLICT_TYPES);

export const TRUST_CONFLICT_SEVERITIES = ["minor", "moderate", "major"] as const;
export type TrustConflictSeverity = (typeof TRUST_CONFLICT_SEVERITIES)[number];
export const trustConflictSeveritySchema = z.enum(TRUST_CONFLICT_SEVERITIES);

export const trustConflictSchema = z.object({
  id: z.string().min(1),
  type: trustConflictTypeSchema,
  severity: trustConflictSeveritySchema,
  description: z.string().min(1),
  /** Evidence link / source ids this conflict was derived from - always resolvable to something real, never invented. */
  sourceIds: z.array(z.string().min(1)),
  detectedAt: z.string()
});
export type TrustConflict = z.infer<typeof trustConflictSchema>;

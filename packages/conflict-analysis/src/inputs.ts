import type { EvidenceLink, RuleMatch, PolicyMatch } from "@denarixx/explanation-models";

/**
 * Every already-computed fact this package needs - conflict-analysis
 * itself never queries a database or does I/O; that gathering is
 * @denarixx/trust-engine's job. Keeping this a plain data struct is what
 * makes conflict detection pure and unit-testable without a database, the
 * same convention @denarixx/risk-scoring's RiskScoringInputs established.
 * Every field is a direct re-projection of data @denarixx/explainability-
 * engine already produced (Phase 6) - nothing here is re-derived or
 * invented.
 */
export interface ConflictAnalysisInputs {
  evidenceLinks: EvidenceLink[];
  /** ExplainabilityReport.limitations - already-flagged gaps, re-projected as unresolved_limitation conflicts. */
  limitations: string[];
  /** Empty for a decision-subject assessment that has no rule matches of its own. */
  ruleMatches: RuleMatch[];
  /** Empty for a risk-subject assessment, which has no policy matches. */
  policyMatches: PolicyMatch[];
  /** ISO timestamp evaluation is being performed "as of" - injected for determinism, mirroring risk-scoring's `now`. */
  now: string;
  freshnessHalfLifeMinutes: number;
}

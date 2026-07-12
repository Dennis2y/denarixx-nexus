import type { RuleMatch } from "@denarixx/explanation-models";
import type { TrustConflict } from "@denarixx/trust-models";

/**
 * evidence_contradiction: two or more of the risk engine's own rule
 * evaluations (@denarixx/risk-engine's already-computed `matched`
 * booleans, snapshotted onto `ruleMatches` by Phase 6) disagree
 * (matched vs. not matched) for the very same riskType - the rule engine
 * itself produced conflicting signals about the same kind of risk.
 */
export function detectEvidenceContradictions(ruleMatches: RuleMatch[], now: string): TrustConflict[] {
  const byRiskType = new Map<string, RuleMatch[]>();
  for (const match of ruleMatches) {
    const bucket = byRiskType.get(match.riskType) ?? [];
    bucket.push(match);
    byRiskType.set(match.riskType, bucket);
  }

  const conflicts: TrustConflict[] = [];
  for (const [riskType, matches] of byRiskType) {
    const matched = matches.filter((m) => m.matched);
    const unmatched = matches.filter((m) => !m.matched);
    if (matched.length > 0 && unmatched.length > 0) {
      conflicts.push({
        id: `evidence_contradiction:${riskType}`,
        type: "evidence_contradiction",
        severity: "moderate",
        description: `Rule evaluations disagree for riskType "${riskType}": ${matched.length} matched, ${unmatched.length} did not.`,
        sourceIds: matches.map((m) => `risk_rule:${m.ruleId ?? m.ruleName}`),
        detectedAt: now
      });
    }
  }
  return conflicts;
}

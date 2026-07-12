import type { PolicyMatch } from "@denarixx/explanation-models";
import type { TrustConflict } from "@denarixx/trust-models";

/**
 * source_disagreement: among matched decision policies
 * (@denarixx/decision-policies' already-computed evaluation, snapshotted
 * onto `policyMatches` by Phase 6), at least one blocks execution while
 * another does not - the policy engine itself produced conflicting
 * guidance for the same decision.
 */
export function detectSourceDisagreement(policyMatches: PolicyMatch[], now: string): TrustConflict[] {
  const matched = policyMatches.filter((m) => m.matched);
  const blocking = matched.filter((m) => m.blocked);
  const nonBlocking = matched.filter((m) => !m.blocked);
  if (blocking.length === 0 || nonBlocking.length === 0) return [];

  return [
    {
      id: "source_disagreement:policies",
      type: "source_disagreement",
      severity: "moderate",
      description: `${blocking.length} matched polic${blocking.length === 1 ? "y" : "ies"} block execution while ${nonBlocking.length} do(es) not.`,
      sourceIds: matched.map((m) => `decision_policy:${m.policyId ?? m.policyName}`),
      detectedAt: now
    }
  ];
}

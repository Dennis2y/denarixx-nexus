import type { PolicyEvaluationContext } from "./context.js";

/**
 * Resolves a dot-path `fact` (e.g. "risk.level", "risk.score",
 * "system.criticality", "decision.type") against the policy evaluation
 * context. Returns `undefined` for any missing segment, treated as
 * "did not match" rather than an error - the same convention
 * @denarixx/risk-rules uses.
 */
export function resolvePolicyFact(fact: string, context: PolicyEvaluationContext): unknown {
  const segments = fact.split(".");
  const [root, ...rest] = segments;

  let current: unknown;
  if (root === "risk") {
    current = context.riskAssessment;
  } else if (root === "system") {
    current = context.system;
  } else if (root === "decision") {
    current = { type: context.decisionType };
  } else {
    return undefined;
  }

  for (const segment of rest) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

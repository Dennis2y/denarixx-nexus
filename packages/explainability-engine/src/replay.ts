import type { ExplainabilityReport } from "@denarixx/explanation-models";
import type { ExplainabilityContext } from "./context.js";
import { buildExplainabilityReport } from "./build.js";

/**
 * Deterministically re-derives an ExplainabilityReport for a historical
 * subject snapshot without persisting anything - proves the pipeline is
 * reproducible for any past state, not just the current one. Callers
 * reconstruct the historical `context` themselves (e.g. from
 * @denarixx/risk-engine's replayHistoricalEvaluation or
 * @denarixx/decision-engine's replayHistoricalDecisionEvaluation output,
 * paired with whatever rule/policy/correlation/timeline data applied at
 * that point in time); this function never queries a database or
 * re-runs another engine's replay logic itself, so it never duplicates
 * risk-engine's/decision-engine's own replay implementations. Calling it
 * twice with the same context and `asOf` always produces byte-identical
 * output, which is exactly what a replay-based determinism check needs.
 */
export function replayExplanation(context: ExplainabilityContext, explanationId: string, asOf: string): ExplainabilityReport {
  return buildExplainabilityReport(context, explanationId, asOf);
}

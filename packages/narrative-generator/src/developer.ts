import type { NarrativeInput } from "./input.js";

/** Structural/debug summary - subject ids, trace-type counts, evidence source-type breakdown, generator version. For engineers inspecting the explanation record itself, not the underlying incident. */
export function buildDeveloperSummaryNarrative(input: NarrativeInput): string {
  const traceCounts: Record<string, number> = {};
  for (const step of input.reasoningChain) {
    traceCounts[step.traceType] = (traceCounts[step.traceType] ?? 0) + 1;
  }
  const traceCountsText = Object.entries(traceCounts)
    .map(([type, count]) => `${type}=${count}`)
    .join(", ");

  const sourceCounts: Record<string, number> = {};
  for (const link of input.evidenceLinks) {
    sourceCounts[link.sourceType] = (sourceCounts[link.sourceType] ?? 0) + 1;
  }
  const sourceCountsText = Object.entries(sourceCounts)
    .map(([type, count]) => `${type}=${count}`)
    .join(", ");

  return (
    `riskId=${input.risk.riskId} decisionId=${input.decision?.decisionId ?? "null"} ` +
    `generatorVersion=${input.generatorVersion} reasoningSteps=${input.reasoningChain.length} (${traceCountsText}) ` +
    `evidenceLinks=${input.evidenceLinks.length} (${sourceCountsText}) confidence=${input.confidence.toFixed(3)} ` +
    `evidenceCompleteness=${input.evidenceCompleteness.toFixed(3)}`
  );
}

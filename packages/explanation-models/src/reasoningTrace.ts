import { z } from "zod";
import { evidenceLinkSchema } from "./evidenceSource.js";

/**
 * The six reasoning-trace types the Phase 6 spec names. Every
 * ReasoningTraceStep is tagged with exactly one, describing which layer
 * of the pipeline it explains: a risk rule condition, a risk score
 * contribution, a decision-policy evaluation, a decision-ranking factor,
 * a timeline/temporal fact, or a correlation-group membership fact.
 */
export const REASONING_TRACE_TYPES = ["rule", "risk", "policy", "decision", "timeline", "correlation"] as const;
export type ReasoningTraceType = (typeof REASONING_TRACE_TYPES)[number];
export const reasoningTraceTypeSchema = z.enum(REASONING_TRACE_TYPES);

/**
 * One link in a reasoning chain. `evidenceIds` points at EvidenceLink
 * entries (never inline evidence) so every step is independently
 * auditable; `detail` carries the already-computed structured payload
 * (a condition trace node, a scoring factor, a policy evaluation result,
 * a ranking factor breakdown, a timeline window, or a correlation
 * summary) verbatim from the package that produced it - reasoning-engine
 * never re-derives these values, only arranges and cross-links them.
 */
export const reasoningStepSchema = z.object({
  stepIndex: z.number().int().min(0),
  traceType: reasoningTraceTypeSchema,
  description: z.string().min(1),
  sourceId: z.string().min(1).nullable(),
  evidenceIds: z.array(z.string().min(1)),
  occurredAt: z.string().nullable(),
  detail: z.record(z.string(), z.unknown())
});
export type ReasoningStep = z.infer<typeof reasoningStepSchema>;

/**
 * A worked, ordered chain from raw event through to final decision - the
 * Phase 6 spec's example (Event -> Correlation -> Risk Rule -> Risk Score
 * -> Decision Rule -> Decision Ranking -> Chosen Recommendation -> Final
 * Decision) is one instance of this shape. Steps are always ordered by
 * stepIndex and describe a single subject (a risk assessment or a
 * decision assessment).
 */
export const reasoningChainSchema = z.array(reasoningStepSchema);
export type ReasoningChain = z.infer<typeof reasoningChainSchema>;

export { evidenceLinkSchema };

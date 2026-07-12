import { z } from "zod";

/**
 * The five trust dimensions named verbatim by the Phase 7 spec
 * (`docs/intelligence-pipeline.md`'s stage 7 description): "evidence
 * quantity, source reliability, agreement, freshness, and known
 * conflicts/gaps". @denarixx/trust-scoring computes one TrustFactor per
 * dimension and combines them into the overall trust score - the same
 * named-weighted-factor shape @denarixx/risk-scoring already established
 * for risk scoring.
 */
export const TRUST_DIMENSIONS = ["evidence_quantity", "source_reliability", "agreement", "freshness", "conflict_penalty"] as const;
export type TrustDimension = (typeof TRUST_DIMENSIONS)[number];
export const trustDimensionSchema = z.enum(TRUST_DIMENSIONS);

export const trustFactorSchema = z.object({
  dimension: trustDimensionSchema,
  /** The raw, un-normalized input this factor was computed from - kept for the explanation layer. */
  rawValue: z.union([z.number(), z.string()]),
  /** 0-1 normalized contribution before weighting. */
  normalized: z.number().min(0).max(1),
  weight: z.number().min(0),
  /** normalized * weight - this factor's actual share of the weighted sum. */
  contribution: z.number(),
  rationale: z.string().min(1)
});
export type TrustFactor = z.infer<typeof trustFactorSchema>;

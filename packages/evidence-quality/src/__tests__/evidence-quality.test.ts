import { describe, expect, it } from "vitest";
import { DEFAULT_TRUST_SCORING_WEIGHTS } from "@denarixx/trust-models";
import type { EvidenceLink } from "@denarixx/explanation-models";
import { computeEvidenceQuantityFactor, deriveEvidenceQualityScore, assessEvidenceQuality, clamp01, normalizeCount } from "../index.js";

function buildEvidenceLink(id: string): EvidenceLink {
  return {
    id,
    sourceType: "risk_assessment",
    sourceId: id,
    description: "evidence",
    value: null,
    capturedAt: new Date().toISOString()
  };
}

describe("normalize helpers", () => {
  it("clamp01 clamps to [0,1] and treats NaN as 0", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
  });

  it("normalizeCount is linear up to the cap, then clamps at 1", () => {
    expect(normalizeCount(0, 5)).toBe(0);
    expect(normalizeCount(2.5, 5)).toBe(0.5);
    expect(normalizeCount(10, 5)).toBe(1);
    expect(normalizeCount(1, 0)).toBe(0);
  });
});

describe("computeEvidenceQuantityFactor", () => {
  it("reaches full normalized credit exactly at minEvidenceForFullQuantity", () => {
    const links = [buildEvidenceLink("a"), buildEvidenceLink("b"), buildEvidenceLink("c")];
    const factor = computeEvidenceQuantityFactor(links, DEFAULT_TRUST_SCORING_WEIGHTS, 3);
    expect(factor.dimension).toBe("evidence_quantity");
    expect(factor.rawValue).toBe(3);
    expect(factor.normalized).toBe(1);
    expect(factor.weight).toBe(DEFAULT_TRUST_SCORING_WEIGHTS.evidenceQuantity);
    expect(factor.contribution).toBeCloseTo(DEFAULT_TRUST_SCORING_WEIGHTS.evidenceQuantity);
  });

  it("gives partial credit below the cap and zero credit for no evidence", () => {
    const oneLink = computeEvidenceQuantityFactor([buildEvidenceLink("a")], DEFAULT_TRUST_SCORING_WEIGHTS, 5);
    expect(oneLink.normalized).toBeCloseTo(0.2);

    const noLinks = computeEvidenceQuantityFactor([], DEFAULT_TRUST_SCORING_WEIGHTS, 5);
    expect(noLinks.normalized).toBe(0);
    expect(noLinks.contribution).toBe(0);
  });
});

describe("deriveEvidenceQualityScore", () => {
  it("passes through evidenceCompleteness unchanged, within [0,1]", () => {
    expect(deriveEvidenceQualityScore(0.75)).toBe(0.75);
    expect(deriveEvidenceQualityScore(1)).toBe(1);
    expect(deriveEvidenceQualityScore(0)).toBe(0);
  });

  it("clamps an out-of-range input defensively", () => {
    expect(deriveEvidenceQualityScore(1.5)).toBe(1);
    expect(deriveEvidenceQualityScore(-0.5)).toBe(0);
  });
});

describe("assessEvidenceQuality", () => {
  it("combines quantity and quality into one deterministic result", () => {
    const links = [buildEvidenceLink("a"), buildEvidenceLink("b")];
    const result = assessEvidenceQuality(links, 0.9, DEFAULT_TRUST_SCORING_WEIGHTS, 5);
    expect(result.evidenceQuantity).toBe(2);
    expect(result.evidenceQualityScore).toBe(0.9);
    expect(result.quantityFactor.normalized).toBeCloseTo(0.4);
  });

  it("is a pure function - same inputs always produce the same result", () => {
    const links = [buildEvidenceLink("a"), buildEvidenceLink("b"), buildEvidenceLink("c")];
    const first = assessEvidenceQuality(links, 0.6, DEFAULT_TRUST_SCORING_WEIGHTS, 4);
    const second = assessEvidenceQuality(links, 0.6, DEFAULT_TRUST_SCORING_WEIGHTS, 4);
    expect(first).toEqual(second);
  });
});

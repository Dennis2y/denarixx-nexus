import { describe, expect, it } from "vitest";
import { DEFAULT_TRUST_SCORING_WEIGHTS, SOURCE_RELIABILITY_PROFILE } from "@denarixx/trust-models";
import type { EvidenceLink, EvidenceSourceType } from "@denarixx/explanation-models";
import { reliabilityOf, computeSourceReliabilityFactor, assessSourceReliability, average, clamp01 } from "../index.js";

function buildEvidenceLink(id: string, sourceType: EvidenceSourceType): EvidenceLink {
  return {
    id,
    sourceType,
    sourceId: id,
    description: "evidence",
    value: null,
    capturedAt: new Date().toISOString()
  };
}

describe("normalize helpers", () => {
  it("average returns 0 for an empty array", () => {
    expect(average([])).toBe(0);
  });

  it("average computes the mean", () => {
    expect(average([0.5, 1])).toBe(0.75);
  });

  it("clamp01 clamps to [0,1]", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
  });
});

describe("reliabilityOf", () => {
  it("looks up the static baseline reliability for a source type", () => {
    expect(reliabilityOf(buildEvidenceLink("a", "event"))).toBe(SOURCE_RELIABILITY_PROFILE.event);
    expect(reliabilityOf(buildEvidenceLink("b", "timeline"))).toBe(SOURCE_RELIABILITY_PROFILE.timeline);
  });
});

describe("computeSourceReliabilityFactor", () => {
  it("averages reliability across mixed source types", () => {
    const links = [buildEvidenceLink("a", "event"), buildEvidenceLink("b", "timeline")];
    const factor = computeSourceReliabilityFactor(links, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.dimension).toBe("source_reliability");
    expect(factor.normalized).toBeCloseTo((SOURCE_RELIABILITY_PROFILE.event + SOURCE_RELIABILITY_PROFILE.timeline) / 2);
    expect(factor.weight).toBe(DEFAULT_TRUST_SCORING_WEIGHTS.sourceReliability);
  });

  it("scores 0 when there is no evidence to base reliability on", () => {
    const factor = computeSourceReliabilityFactor([], DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.normalized).toBe(0);
    expect(factor.contribution).toBe(0);
  });

  it("scores the profile's exact value for a single homogeneous source type", () => {
    const links = [buildEvidenceLink("a", "risk_assessment"), buildEvidenceLink("b", "risk_assessment")];
    const factor = computeSourceReliabilityFactor(links, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.normalized).toBe(SOURCE_RELIABILITY_PROFILE.risk_assessment);
  });
});

describe("assessSourceReliability", () => {
  it("is a pure function - same inputs always produce the same result", () => {
    const links = [buildEvidenceLink("a", "event"), buildEvidenceLink("b", "risk_rule")];
    const first = assessSourceReliability(links, DEFAULT_TRUST_SCORING_WEIGHTS);
    const second = assessSourceReliability(links, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(first).toEqual(second);
    expect(first.sourceReliabilityScore).toBe(first.reliabilityFactor.normalized);
  });
});

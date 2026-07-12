import type { RiskLevel, RiskLevelThresholds, RiskScoringWeights } from "@denarixx/risk-models";
import type { RiskScoringInputs } from "./inputs.js";
import { clamp01, normalizeCount, timeDecayFactor, average } from "./normalize.js";
import { normalizeSeverity } from "./severity.js";
import { RISK_SCORING_CAPS, DEFAULT_TIME_DECAY_HALF_LIFE_MINUTES, MIN_EVIDENCE_FOR_FULL_CONFIDENCE } from "./caps.js";

export interface RiskFactorScore {
  factor: keyof RiskScoringWeights;
  /** The raw, un-normalized input value this factor was computed from - kept for the explanation layer. */
  rawValue: number | string;
  /** 0-1 normalized contribution before weighting. */
  normalized: number;
  weight: number;
  /** normalized * weight - this factor's actual share of the weighted sum. */
  contribution: number;
}

export interface RiskScoringResult {
  score: number;
  level: RiskLevel;
  confidence: number;
  factors: RiskFactorScore[];
}

function factor(name: keyof RiskScoringWeights, rawValue: number | string, normalized: number, weight: number): RiskFactorScore {
  const clamped = clamp01(normalized);
  return { factor: name, rawValue, normalized: clamped, weight, contribution: clamped * weight };
}

/**
 * Deterministic 0-100 weighted risk score. Every factor is a pure
 * function of `inputs` and the configured weights/caps - there is no
 * randomness, no model inference, and re-running this with the same
 * inputs always produces exactly the same score (required for historical
 * replay to be meaningful).
 */
export function computeRiskScore(
  inputs: RiskScoringInputs,
  weights: RiskScoringWeights,
  levelThresholds: RiskLevelThresholds
): RiskScoringResult {
  const criticalityMultiplier =
    inputs.criticalityMultipliers[inputs.systemCriticality] ?? inputs.criticalityMultipliers["standard"] ?? 0.4;

  const factors: RiskFactorScore[] = [
    factor("severity", inputs.severity, normalizeSeverity(inputs.severity), weights.severity),
    factor("frequency", inputs.frequencyCount, normalizeCount(inputs.frequencyCount, RISK_SCORING_CAPS.frequency), weights.frequency),
    factor(
      "recurrence",
      inputs.recurrenceCount,
      normalizeCount(inputs.recurrenceCount, RISK_SCORING_CAPS.recurrence),
      weights.recurrence
    ),
    factor(
      "timeDecay",
      inputs.occurredAt,
      timeDecayFactor(inputs.occurredAt, inputs.now, DEFAULT_TIME_DECAY_HALF_LIFE_MINUTES),
      weights.timeDecay
    ),
    factor(
      "correlationSize",
      inputs.correlationGroupSize,
      normalizeCount(inputs.correlationGroupSize, RISK_SCORING_CAPS.correlationGroupSize),
      weights.correlationSize
    ),
    factor("evidenceStrength", average(inputs.evidenceReliabilities), average(inputs.evidenceReliabilities), weights.evidenceStrength),
    factor("systemCriticality", inputs.systemCriticality, criticalityMultiplier, weights.systemCriticality),
    factor(
      "historicalOccurrence",
      inputs.historicalOccurrenceCount,
      normalizeCount(inputs.historicalOccurrenceCount, RISK_SCORING_CAPS.historicalOccurrence),
      weights.historicalOccurrence
    ),
    factor(
      "activeIncidentOverlap",
      inputs.activeIncidentOverlapCount,
      normalizeCount(inputs.activeIncidentOverlapCount, RISK_SCORING_CAPS.activeIncidentOverlap),
      weights.activeIncidentOverlap
    )
  ];

  const totalWeight = factors.reduce((sum, f) => sum + f.weight, 0);
  const weightedSum = factors.reduce((sum, f) => sum + f.contribution, 0);
  const normalizedScore = totalWeight > 0 ? clamp01(weightedSum / totalWeight) : 0;
  const score = Math.round(normalizedScore * 100);

  const confidence = computeConfidence(inputs.evidenceReliabilities);

  return { score, level: scoreToRiskLevel(score, levelThresholds), confidence, factors };
}

/**
 * Highest level whose threshold the score meets or exceeds - CRITICAL
 * checked first. Exported separately (not just inlined into
 * computeRiskScore) so risk-engine can re-derive a level for a
 * tenant-specific threshold set without re-running the whole scoring pass
 * (e.g. after an operator changes thresholds).
 */
export function scoreToRiskLevel(score: number, thresholds: RiskLevelThresholds): RiskLevel {
  const order: RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NONE"];
  for (const level of order) {
    if (score >= thresholds[level]) return level;
  }
  return "NONE";
}

/**
 * Confidence (0-1) reflects evidence quantity and quality only - never the
 * score itself. A HIGH-scoring risk resting on one weak piece of evidence
 * should report low confidence; that distinction is intentional.
 */
export function computeConfidence(evidenceReliabilities: number[]): number {
  if (evidenceReliabilities.length === 0) return 0;
  const quality = average(evidenceReliabilities);
  const quantity = clamp01(evidenceReliabilities.length / MIN_EVIDENCE_FOR_FULL_CONFIDENCE);
  return clamp01(quality * quantity);
}

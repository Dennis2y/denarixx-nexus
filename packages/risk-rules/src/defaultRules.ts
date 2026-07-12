import type { RiskRuleInput } from "@denarixx/risk-models";

/**
 * Illustrative example rules, matching the Phase 4 spec's own examples -
 * these are plain data, not logic, and are not inserted anywhere
 * automatically. A tenant (or an operator via seeding tooling) opts in by
 * inserting rows into `risk_rules`; this export exists so that opt-in has
 * a sane, documented starting point instead of requiring every tenant to
 * author rules from a blank slate.
 */
export const DEFAULT_RISK_RULES: RiskRuleInput[] = [
  {
    name: "Temperature/pressure disagreement",
    description:
      "High operational risk when temperature exceeds threshold, pressure is reported abnormal, and sensors disagree within the window - directly matches the Phase 4 spec's example rule.",
    category: "Operational",
    riskType: "sensor-disagreement",
    baseRiskLevel: "HIGH",
    enabled: true,
    windowMinutes: 10,
    conditions: {
      kind: "all",
      conditions: [
        { kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 },
        { kind: "fieldCompare", fact: "event.payload.pressureAbnormal", op: "==", value: true },
        {
          kind: "fieldVariance",
          fact: "event.payload.sensorReading",
          op: "disagreesAcrossGroup",
          tolerance: 5,
          minSamples: 2
        }
      ]
    }
  },
  {
    name: "Repeated high-severity events",
    description: "Reliability risk when 3 or more high-or-worse severity events correlate within 30 minutes.",
    category: "Reliability",
    riskType: "repeated-high-severity",
    baseRiskLevel: "MEDIUM",
    enabled: true,
    windowMinutes: 30,
    conditions: {
      kind: "all",
      conditions: [
        { kind: "severityAtLeast", severity: "high" },
        { kind: "correlationSizeAtLeast", count: 3 }
      ]
    }
  },
  {
    name: "Single critical-severity event",
    description: "Safety risk raised immediately on any single critical-severity event, no correlation required.",
    category: "Safety",
    riskType: "critical-severity",
    baseRiskLevel: "CRITICAL",
    enabled: true,
    windowMinutes: 1,
    conditions: { kind: "severityAtLeast", severity: "critical" }
  }
];

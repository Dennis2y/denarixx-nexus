import { describe, expect, it } from "vitest";
import { simulateDecision } from "../simulate.js";
import { simulateEachDecisionType } from "../batch.js";
import { describeMagnitude, describeDowntime } from "../describe.js";
import type { SimulationRiskInput } from "../simulate.js";

function buildRisk(overrides: Partial<SimulationRiskInput & { riskId: string }> = {}): SimulationRiskInput & { riskId: string } {
  return {
    riskId: "risk-1",
    systemId: "reactor-control",
    riskType: "test-risk",
    riskLevel: "HIGH",
    riskScore: 70,
    ...overrides
  };
}

describe("describeMagnitude", () => {
  it("buckets 0-1 values into the correct fixed word", () => {
    expect(describeMagnitude(0.0)).toBe("minimal");
    expect(describeMagnitude(0.05)).toBe("minimal");
    expect(describeMagnitude(0.2)).toBe("low");
    expect(describeMagnitude(0.45)).toBe("moderate");
    expect(describeMagnitude(0.7)).toBe("high");
    expect(describeMagnitude(0.95)).toBe("severe");
  });
});

describe("describeDowntime", () => {
  it("describes zero minutes as no downtime, and any positive value with the exact minute count", () => {
    expect(describeDowntime(0)).toBe("no expected downtime");
    expect(describeDowntime(5)).toBe("an estimated 5 minute(s) of downtime");
  });
});

describe("simulateDecision", () => {
  it("is deterministic - identical inputs always produce byte-identical output", () => {
    const risk = buildRisk();
    const first = simulateDecision(risk, "Restart");
    const second = simulateDecision(risk, "Restart");
    expect(first).toEqual(second);
  });

  it("projects a lower risk score/level for a high-riskReduction action (Shutdown) than a low one (Monitor)", () => {
    const risk = buildRisk({ riskScore: 80, riskLevel: "CRITICAL" });
    const shutdown = simulateDecision(risk, "Shutdown");
    const monitor = simulateDecision(risk, "Monitor");
    expect(shutdown.projectedRiskScore).toBeLessThan(monitor.projectedRiskScore);
  });

  it("Ignore (0 risk reduction) leaves the projected score exactly unchanged and says so in expectedOutcome", () => {
    const risk = buildRisk({ riskScore: 55, riskLevel: "MEDIUM" });
    const result = simulateDecision(risk, "Ignore");
    expect(result.projectedRiskScore).toBe(55);
    expect(result.projectedRiskLevel).toBe("MEDIUM");
    expect(result.expectedOutcome).toContain("expected to remain at 55");
  });

  it("a decisionType with nonzero risk reduction lowers the projected score and says so in expectedOutcome", () => {
    const risk = buildRisk({ riskScore: 70, riskLevel: "HIGH" });
    const result = simulateDecision(risk, "Restart");
    expect(result.projectedRiskScore).toBeLessThan(70);
    expect(result.expectedOutcome).toContain("expected to move from HIGH (70)");
  });

  it("carries a null decisionId by default, and the given decisionId when passed", () => {
    const risk = buildRisk();
    expect(simulateDecision(risk, "Restart").decisionId).toBeNull();
    expect(simulateDecision(risk, "Restart", { decisionId: "decision-123" }).decisionId).toBe("decision-123");
  });

  it("always includes the 3 base assumptions, plus a decisionType-specific one when defined", () => {
    const risk = buildRisk();
    const shutdown = simulateDecision(risk, "Shutdown");
    expect(shutdown.assumptions.length).toBe(4);
    expect(shutdown.assumptions.some((a) => a.includes("full service outage"))).toBe(true);

    const monitor = simulateDecision(risk, "Monitor");
    expect(monitor.assumptions.length).toBe(3);
  });

  it("falls back to the default profile for an unrecognized tenant-custom decisionType without throwing", () => {
    const risk = buildRisk();
    expect(() => simulateDecision(risk, "SomeTenantAction")).not.toThrow();
  });
});

describe("simulateEachDecisionType", () => {
  it("returns exactly one outcome per requested decisionType, each internally consistent with simulateDecision", () => {
    const risk = buildRisk();
    const types = ["Restart", "Shutdown", "Monitor"];
    const outcomes = simulateEachDecisionType(risk, types);
    expect(outcomes).toHaveLength(3);
    outcomes.forEach((outcome, i) => {
      expect(outcome.decisionType).toBe(types[i]);
      expect(outcome).toEqual(simulateDecision(risk, types[i]!));
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  explainabilityReportSchema,
  selectNarrative,
  reasoningStepSchema,
  evidenceLinkSchema,
  ruleMatchSchema,
  policyMatchSchema,
  visualGraphSchema,
  EXPLANATION_SUBJECT_TYPES,
  EVIDENCE_SOURCE_TYPES,
  REASONING_TRACE_TYPES,
  NARRATIVE_AUDIENCES,
  VISUAL_GRAPH_TYPES
} from "../index.js";

function buildValidReport() {
  return {
    explanationId: "exp-1",
    tenantId: "tenant-1",
    subjectType: "risk_assessment" as const,
    riskAssessmentId: "risk-1",
    decisionAssessmentId: null,
    systemId: "system-1",
    entityId: null,
    generatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    summary: "Summary text",
    reasoningChain: [
      {
        stepIndex: 0,
        traceType: "rule" as const,
        description: "Rule matched",
        sourceId: "rule-1",
        evidenceIds: ["ev-1"],
        occurredAt: null,
        detail: {}
      }
    ],
    evidenceLinks: [
      {
        id: "ev-1",
        sourceType: "risk_rule" as const,
        sourceId: "rule-1",
        description: "Evidence description",
        value: null,
        capturedAt: new Date().toISOString()
      }
    ],
    ruleMatches: [
      { ruleId: "rule-1", ruleName: "Rule 1", riskType: "type", category: "category", matched: true, conditionSummary: "cond" }
    ],
    policyMatches: [],
    narrativeExecutive: "Executive text",
    narrativeTechnical: "Technical text",
    narrativeOperator: "Operator text",
    narrativeAuditor: "Auditor text",
    narrativeDeveloperSummary: "Developer text",
    visualGraphs: [{ graphType: "reasoning_graph" as const, nodes: [], edges: [] }],
    confidence: 0.8,
    evidenceCompleteness: 1,
    contributingFactors: ["factor a"],
    limitations: [],
    generatorVersion: "1.0.0"
  };
}

describe("explanation-models package boundary", () => {
  it("exposes exactly the six reasoning trace types the Phase 6 spec names", () => {
    expect(REASONING_TRACE_TYPES).toEqual(["rule", "risk", "policy", "decision", "timeline", "correlation"]);
  });

  it("exposes exactly the seven evidence source types the Phase 6 spec names", () => {
    expect(EVIDENCE_SOURCE_TYPES).toHaveLength(7);
  });

  it("exposes exactly the five narrative audiences the Phase 6 spec names", () => {
    expect(NARRATIVE_AUDIENCES).toHaveLength(5);
  });

  it("exposes exactly the five visual graph types the Phase 6 spec names", () => {
    expect(VISUAL_GRAPH_TYPES).toHaveLength(5);
  });

  it("exposes exactly the two explanation subject types", () => {
    expect(EXPLANATION_SUBJECT_TYPES).toEqual(["risk_assessment", "decision_assessment"]);
  });
});

describe("explainabilityReportSchema", () => {
  it("parses a fully-populated, valid report", () => {
    const result = explainabilityReportSchema.safeParse(buildValidReport());
    expect(result.success).toBe(true);
  });

  it("rejects a report missing a required narrative", () => {
    const report = buildValidReport() as Record<string, unknown>;
    delete report.narrativeExecutive;
    const result = explainabilityReportSchema.safeParse(report);
    expect(result.success).toBe(false);
  });

  it("rejects confidence outside [0,1]", () => {
    const report = { ...buildValidReport(), confidence: 1.5 };
    const result = explainabilityReportSchema.safeParse(report);
    expect(result.success).toBe(false);
  });
});

describe("selectNarrative", () => {
  const report = buildValidReport();

  it.each(["executive", "technical", "operator", "auditor", "developer_summary"] as const)(
    "returns the %s narrative",
    (audience) => {
      const expected = {
        executive: report.narrativeExecutive,
        technical: report.narrativeTechnical,
        operator: report.narrativeOperator,
        auditor: report.narrativeAuditor,
        developer_summary: report.narrativeDeveloperSummary
      }[audience];
      expect(selectNarrative(report, audience)).toBe(expected);
    }
  );
});

describe("component schemas", () => {
  it("parses a reasoning step", () => {
    expect(
      reasoningStepSchema.safeParse({
        stepIndex: 0,
        traceType: "correlation",
        description: "desc",
        sourceId: null,
        evidenceIds: [],
        occurredAt: null,
        detail: {}
      }).success
    ).toBe(true);
  });

  it("parses an evidence link", () => {
    expect(
      evidenceLinkSchema.safeParse({
        id: "e1",
        sourceType: "event",
        sourceId: "evt-1",
        description: "desc",
        value: { a: 1 },
        capturedAt: new Date().toISOString()
      }).success
    ).toBe(true);
  });

  it("parses a rule match", () => {
    expect(
      ruleMatchSchema.safeParse({
        ruleId: null,
        ruleName: "name",
        riskType: "type",
        category: "cat",
        matched: false,
        conditionSummary: "summary"
      }).success
    ).toBe(true);
  });

  it("parses a policy match", () => {
    expect(
      policyMatchSchema.safeParse({
        policyId: "p1",
        policyName: "name",
        effect: "block",
        matched: true,
        blocked: true,
        requiredApprovalRoles: ["admin"]
      }).success
    ).toBe(true);
  });

  it("parses a visual graph", () => {
    expect(
      visualGraphSchema.safeParse({
        graphType: "evidence_graph",
        nodes: [{ id: "n1", label: "Node", kind: "event", data: {} }],
        edges: [{ from: "n1", to: "n1", label: null, kind: "self" }]
      }).success
    ).toBe(true);
  });
});

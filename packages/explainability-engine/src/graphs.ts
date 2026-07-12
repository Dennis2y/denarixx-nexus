import type { ReasoningStep, EvidenceLink, VisualGraph, GraphNode, GraphEdge } from "@denarixx/explanation-models";
import type { ExplainabilityContext } from "./context.js";

/**
 * Builds all five visual reasoning graph types the Phase 6 spec names,
 * for UI consumption. Every graph is a pure re-projection of data this
 * package already computed elsewhere (the reasoning chain, evidence
 * links, the gathered context's own objects) - nothing here performs any
 * new computation or judgment.
 */
export function buildVisualGraphs(
  context: ExplainabilityContext,
  reasoningChain: ReasoningStep[],
  evidenceLinks: EvidenceLink[]
): VisualGraph[] {
  return [
    buildDecisionTreeGraph(context),
    buildReasoningGraph(reasoningChain),
    buildTimelineGraph(context),
    buildEvidenceGraph(reasoningChain, evidenceLinks),
    buildDependencyGraph(context)
  ];
}

function buildDecisionTreeGraph(context: ExplainabilityContext): VisualGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  nodes.push({ id: `risk:${context.risk.riskId}`, label: context.risk.riskType, kind: "risk_assessment", data: { riskLevel: context.risk.riskLevel } });

  if (context.decision) {
    const decision = context.decision;
    const options = [decision.recommendedAction, ...decision.alternativeActions];
    for (const option of options) {
      const nodeId = `option:${option.decisionType}`;
      nodes.push({
        id: nodeId,
        label: option.decisionType,
        kind: option.isRecommended ? "recommended_option" : "alternative_option",
        data: { rank: option.rank, rankScore: option.rankScore, isRecommended: option.isRecommended }
      });
      edges.push({ from: `risk:${context.risk.riskId}`, to: nodeId, label: null, kind: "candidate" });
    }
  }

  return { graphType: "decision_tree", nodes, edges };
}

function buildReasoningGraph(reasoningChain: ReasoningStep[]): VisualGraph {
  const nodes: GraphNode[] = reasoningChain.map((step) => ({
    id: `step:${step.stepIndex}`,
    label: `${step.traceType}`,
    kind: step.traceType,
    data: { description: step.description, sourceId: step.sourceId }
  }));
  const edges: GraphEdge[] = [];
  for (let i = 0; i < reasoningChain.length - 1; i++) {
    edges.push({ from: `step:${reasoningChain[i]!.stepIndex}`, to: `step:${reasoningChain[i + 1]!.stepIndex}`, label: null, kind: "next" });
  }
  return { graphType: "reasoning_graph", nodes, edges };
}

function buildTimelineGraph(context: ExplainabilityContext): VisualGraph {
  const nodes: GraphNode[] = context.timelineEvents.map((event) => ({
    id: `event:${event.eventId}`,
    label: `${event.eventType} @ ${event.occurredAt}`,
    kind: "event",
    data: { severity: event.severity, occurredAt: event.occurredAt }
  }));
  const edges: GraphEdge[] = [];
  for (let i = 0; i < context.timelineEvents.length - 1; i++) {
    edges.push({
      from: `event:${context.timelineEvents[i]!.eventId}`,
      to: `event:${context.timelineEvents[i + 1]!.eventId}`,
      label: null,
      kind: "precedes"
    });
  }
  return { graphType: "timeline_graph", nodes, edges };
}

function buildEvidenceGraph(reasoningChain: ReasoningStep[], evidenceLinks: EvidenceLink[]): VisualGraph {
  const nodes: GraphNode[] = [
    ...reasoningChain.map((step) => ({
      id: `step:${step.stepIndex}`,
      label: step.traceType,
      kind: "step",
      data: { description: step.description }
    })),
    ...evidenceLinks.map((link) => ({
      id: `evidence:${link.id}`,
      label: link.sourceType,
      kind: "evidence",
      data: { sourceId: link.sourceId, description: link.description }
    }))
  ];
  const edges: GraphEdge[] = [];
  for (const step of reasoningChain) {
    for (const evidenceId of step.evidenceIds) {
      edges.push({ from: `step:${step.stepIndex}`, to: `evidence:${evidenceId}`, label: null, kind: "cites" });
    }
  }
  return { graphType: "evidence_graph", nodes, edges };
}

function buildDependencyGraph(context: ExplainabilityContext): VisualGraph {
  const nodes: GraphNode[] = [{ id: `risk:${context.risk.riskId}`, label: "Risk Assessment", kind: "risk_assessment", data: {} }];
  const edges: GraphEdge[] = [];

  if (context.matchedRule) {
    nodes.push({ id: `rule:${context.matchedRule.id}`, label: context.matchedRule.name, kind: "risk_rule", data: {} });
    edges.push({ from: `rule:${context.matchedRule.id}`, to: `risk:${context.risk.riskId}`, label: null, kind: "supports" });
  }

  if (context.correlationGroup) {
    nodes.push({ id: `correlation:${context.correlationGroup.id}`, label: "Correlation Group", kind: "correlation_group", data: {} });
    edges.push({ from: `correlation:${context.correlationGroup.id}`, to: `risk:${context.risk.riskId}`, label: null, kind: "supports" });
  }

  if (context.decision) {
    const decisionNodeId = `decision:${context.decision.decisionId}`;
    nodes.push({ id: decisionNodeId, label: "Decision Assessment", kind: "decision_assessment", data: {} });
    edges.push({ from: `risk:${context.risk.riskId}`, to: decisionNodeId, label: null, kind: "informs" });

    for (const policy of context.matchedPolicies) {
      const policyNodeId = `policy:${policy.id}`;
      nodes.push({ id: policyNodeId, label: policy.name, kind: "decision_policy", data: { effect: policy.effect } });
      edges.push({ from: policyNodeId, to: decisionNodeId, label: policy.effect, kind: "constrains" });
    }
  }

  return { graphType: "dependency_graph", nodes, edges };
}

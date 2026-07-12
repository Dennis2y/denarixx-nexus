import type { ReasoningStep } from "@denarixx/explanation-models";
import { evidenceLinkId } from "@denarixx/evidence-engine";
import type { ReasoningInput } from "./input.js";

/**
 * The worked reasoning chain the Phase 6 spec's example describes -
 * Event -> Correlation -> Risk Rule -> Risk Score -> Decision Policy ->
 * Decision Ranking/Recommendation - built as a plain, ordered sequence
 * of steps. Every step's `evidenceIds` points at the exact id
 * @denarixx/evidence-engine's evidenceLinkId would produce for the same
 * underlying fact, so evidence-engine and reasoning-engine always agree
 * on citation identity without either one importing the other's output.
 * Steps whose underlying data is absent (no correlation group, no
 * decision yet) are simply omitted, never fabricated.
 */
export function buildReasoningChain(input: ReasoningInput): ReasoningStep[] {
  const steps: ReasoningStep[] = [];
  let index = 0;

  if (input.timelineEvents.length > 0) {
    const first = input.timelineEvents[0]!;
    const last = input.timelineEvents[input.timelineEvents.length - 1]!;
    const windowKey = `${first.systemId}:${first.eventId}:${last.eventId}`;
    steps.push({
      stepIndex: index++,
      traceType: "timeline",
      description: `${input.timelineEvents.length} event(s) observed on ${first.systemId} between ${first.occurredAt} and ${last.occurredAt}.`,
      sourceId: windowKey,
      evidenceIds: [evidenceLinkId("timeline", windowKey)],
      occurredAt: first.occurredAt,
      detail: { eventCount: input.timelineEvents.length, from: first.occurredAt, to: last.occurredAt }
    });
  }

  if (input.correlationGroup) {
    const group = input.correlationGroup;
    steps.push({
      stepIndex: index++,
      traceType: "correlation",
      description: `Events correlated into group ${group.id} on [${group.matchedKeys.join(", ")}] (${group.eventCount} event(s)).`,
      sourceId: group.id,
      evidenceIds: [evidenceLinkId("correlation_group", group.id)],
      occurredAt: group.lastActivityAt,
      detail: { eventCount: group.eventCount, matchedKeys: group.matchedKeys }
    });
  }

  const ruleMatchedStep = input.risk.reasoningTrace.find((s) => s.kind === "rule_matched");
  const ruleId = input.matchedRule?.id ?? (ruleMatchedStep?.detail?.ruleId as string | undefined) ?? null;
  steps.push({
    stepIndex: index++,
    traceType: "rule",
    description:
      ruleMatchedStep?.description ??
      `Risk rule for "${input.risk.riskType}" (${input.risk.category}) matched on ${input.risk.systemId}.`,
    sourceId: ruleId,
    evidenceIds: ruleId ? [evidenceLinkId("risk_rule", ruleId)] : [],
    occurredAt: input.risk.createdAt,
    detail: ruleMatchedStep?.detail ?? { riskType: input.risk.riskType, category: input.risk.category }
  });

  steps.push({
    stepIndex: index++,
    traceType: "risk",
    description: `Risk scored ${input.risk.riskScore}/100 (${input.risk.riskLevel}, confidence ${(input.risk.confidence * 100).toFixed(0)}%) on ${input.risk.systemId}.`,
    sourceId: input.risk.riskId,
    evidenceIds: [evidenceLinkId("risk_assessment", input.risk.riskId)],
    occurredAt: input.risk.createdAt,
    detail: { riskScore: input.risk.riskScore, riskLevel: input.risk.riskLevel, confidence: input.risk.confidence }
  });

  if (input.decision) {
    const decision = input.decision;
    const policyStep = decision.reasoningTrace.find((s) => s.kind === "policy_evaluated");
    if (input.matchedPolicies.length > 0 || policyStep) {
      steps.push({
        stepIndex: index++,
        traceType: "policy",
        description:
          policyStep?.description ?? `Evaluated ${input.matchedPolicies.length} decision polic(y/ies) for ${decision.decisionId}.`,
        sourceId: decision.decisionId,
        evidenceIds: input.matchedPolicies.map((p) => evidenceLinkId("decision_policy", p.id)),
        occurredAt: decision.createdAt,
        detail: policyStep?.detail ?? {}
      });
    }

    const rankedStep = decision.reasoningTrace.find((s) => s.kind === "option_ranked");
    steps.push({
      stepIndex: index++,
      traceType: "decision",
      description:
        rankedStep?.description ??
        `Recommended "${decision.decisionType}" (score ${decision.decisionScore}, priority ${decision.priority}) for ${decision.systemId}.`,
      sourceId: decision.decisionId,
      evidenceIds: [evidenceLinkId("historical_decision", decision.decisionId)],
      occurredAt: decision.createdAt,
      detail: rankedStep?.detail ?? { decisionType: decision.decisionType, decisionScore: decision.decisionScore }
    });
  }

  return steps;
}

import type { ExplainabilityReport } from "@denarixx/explanation-models";
import {
  buildEvidenceFromRiskAssessment,
  buildEvidenceFromDecisionAssessment,
  buildEvidenceFromCorrelationGroup,
  buildEvidenceFromTimeline,
  buildEvidenceFromRiskRule,
  buildEvidenceFromPolicies,
  dedupeEvidenceLinks,
  validateEvidenceGrounding,
  computeEvidenceCompleteness,
  evidenceLinkId,
  type KnownSourceIds
} from "@denarixx/evidence-engine";
import { buildReasoningChain, buildRuleMatches, buildPolicyMatches } from "@denarixx/reasoning-engine";
import { generateNarratives } from "@denarixx/narrative-generator";
import type { ExplainabilityContext } from "./context.js";
import { buildVisualGraphs } from "./graphs.js";
import { deriveLimitations } from "./limitations.js";

const GENERATOR_VERSION = "1.0.0";

function topContributingFactors(context: ExplainabilityContext): string[] {
  const scoringSteps = context.risk.reasoningTrace.filter((s) => s.kind === "scoring_factor");
  return scoringSteps
    .map((s) => s.detail as { factor?: string; contribution?: number } | undefined)
    .filter((d): d is { factor: string; contribution: number } => typeof d?.factor === "string" && typeof d?.contribution === "number")
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 3)
    .map((d) => `${d.factor} (contribution ${d.contribution.toFixed(3)})`);
}

/** The ruleId a risk assessment's rule_matched reasoningTrace step recorded, regardless of whether the live rule definition could still be resolved. */
function resolveRuleId(context: ExplainabilityContext): string | null {
  if (context.matchedRule) return context.matchedRule.id;
  const ruleMatchedStep = context.risk.reasoningTrace.find((s) => s.kind === "rule_matched");
  return (ruleMatchedStep?.detail?.ruleId as string | undefined) ?? null;
}

function buildKnownSourceIds(context: ExplainabilityContext): KnownSourceIds {
  const riskAssessmentIds = new Set<string>([context.risk.riskId]);
  const eventIds = new Set<string>([
    ...context.risk.contributingEvents,
    ...context.risk.supportingEvidence.filter((e) => e.kind === "event" || e.kind === "sensorValue").map((e) => e.refId),
    ...context.timelineEvents.map((e) => e.eventId)
  ]);
  const timelineIds = new Set<string>(
    context.timelineEvents.length > 0
      ? [`${context.timelineEvents[0]!.systemId}:${context.timelineEvents[0]!.eventId}:${context.timelineEvents[context.timelineEvents.length - 1]!.eventId}`]
      : []
  );
  const correlationGroupIds = new Set<string>([
    ...context.risk.supportingEvidence.filter((e) => e.kind === "correlation").map((e) => e.refId),
    ...(context.correlationGroup ? [context.correlationGroup.id] : [])
  ]);
  const riskRuleIds = new Set<string>(
    [context.matchedRule?.id, resolveRuleId(context)].filter((id): id is string => typeof id === "string")
  );
  const decisionPolicyIds = new Set<string>(context.matchedPolicies.map((p) => p.id));
  const historicalDecisionIds = new Set<string>(context.decision ? [context.decision.decisionId] : []);

  if (context.decision) {
    for (const item of context.decision.supportingEvidence) {
      if (item.kind === "riskAssessment" || item.kind === "riskEvidence") riskAssessmentIds.add(item.refId);
      if (item.kind === "event") eventIds.add(item.refId);
      if (item.kind === "correlation") correlationGroupIds.add(item.refId);
      if (item.kind === "policy") decisionPolicyIds.add(item.refId);
      if (item.kind === "historicalDecision") historicalDecisionIds.add(item.refId);
    }
  }
  for (const item of context.risk.supportingEvidence) {
    if (item.kind === "previousIncident") riskAssessmentIds.add(item.refId);
  }

  return {
    risk_assessment: riskAssessmentIds,
    event: eventIds,
    timeline: timelineIds,
    correlation_group: correlationGroupIds,
    risk_rule: riskRuleIds,
    decision_policy: decisionPolicyIds,
    historical_decision: historicalDecisionIds
  };
}

/**
 * The pure heart of the Explainability Engine: given a fully-gathered
 * context, deterministically assembles the complete ExplainabilityReport
 * - evidence, reasoning chain, rule/policy matches, five narratives,
 * five visual graphs, confidence/completeness, and limitations. Touches
 * no database; @denarixx/explainability-engine's persist.ts is the only
 * caller that writes the result anywhere. Re-running this against the
 * same context and `now` always produces byte-identical output (aside
 * from `explanationId`, assigned by the caller).
 */
export function buildExplainabilityReport(context: ExplainabilityContext, explanationId: string, now: string): ExplainabilityReport {
  const reasoningChain = buildReasoningChain({
    risk: context.risk,
    matchedRule: context.matchedRule,
    correlationGroup: context.correlationGroup,
    timelineEvents: context.timelineEvents,
    decision: context.decision,
    matchedPolicies: context.matchedPolicies,
    now
  });

  const ruleMatches = buildRuleMatches(context.risk, context.matchedRule);
  const policyMatches = context.decision ? buildPolicyMatches(context.decision, context.matchedPolicies) : [];

  let evidenceLinks = [
    ...buildEvidenceFromRiskAssessment(context.risk, now, true),
    ...(context.decision ? buildEvidenceFromDecisionAssessment(context.decision, now, true) : []),
    ...(context.correlationGroup ? [buildEvidenceFromCorrelationGroup(context.correlationGroup, now)] : []),
    ...(context.matchedRule ? [buildEvidenceFromRiskRule(context.matchedRule, now)] : []),
    ...buildEvidenceFromPolicies(context.matchedPolicies, now)
  ];
  if (!context.matchedRule) {
    const fallbackRuleId = resolveRuleId(context);
    if (fallbackRuleId) {
      const ruleMatchedStep = context.risk.reasoningTrace.find((s) => s.kind === "rule_matched");
      evidenceLinks.push({
        id: evidenceLinkId("risk_rule", fallbackRuleId),
        sourceType: "risk_rule",
        sourceId: fallbackRuleId,
        description: `Risk rule ${fallbackRuleId} (definition no longer available; reconstructed from this assessment's own reasoning trace).`,
        value: ruleMatchedStep?.detail ?? null,
        capturedAt: now
      });
    }
  }
  const timelineEvidence = buildEvidenceFromTimeline(context.timelineEvents, now);
  if (timelineEvidence) evidenceLinks.push(timelineEvidence);
  evidenceLinks = dedupeEvidenceLinks(evidenceLinks);

  validateEvidenceGrounding(evidenceLinks, buildKnownSourceIds(context));

  const narratives = generateNarratives({
    risk: context.risk,
    decision: context.decision,
    reasoningChain,
    ruleMatches,
    policyMatches,
    evidenceLinks,
    confidence: context.decision ? context.decision.confidence : context.risk.confidence,
    evidenceCompleteness: computeEvidenceCompleteness(reasoningChain),
    generatorVersion: GENERATOR_VERSION
  });

  const visualGraphs = buildVisualGraphs(context, reasoningChain, evidenceLinks);
  const evidenceCompleteness = computeEvidenceCompleteness(reasoningChain);
  const confidence = context.decision ? context.decision.confidence : context.risk.confidence;
  const limitations = deriveLimitations(context, policyMatches);

  const summary =
    context.subjectType === "risk_assessment"
      ? `Explains risk assessment ${context.risk.riskId} (${context.risk.riskLevel}, score ${context.risk.riskScore}) via ${reasoningChain.length} reasoning step(s) and ${evidenceLinks.length} evidence citation(s).`
      : `Explains decision assessment ${context.decision!.decisionId} (${context.decision!.decisionType}, priority ${context.decision!.priority}) via ${reasoningChain.length} reasoning step(s) and ${evidenceLinks.length} evidence citation(s).`;

  return {
    explanationId,
    tenantId: context.risk.tenantId,
    subjectType: context.subjectType,
    riskAssessmentId: context.risk.riskId,
    decisionAssessmentId: context.decision?.decisionId ?? null,
    systemId: context.subjectType === "risk_assessment" ? context.risk.systemId : context.decision!.systemId,
    entityId: context.subjectType === "risk_assessment" ? context.risk.entityId : context.decision!.entityId,
    generatedAt: now,
    updatedAt: now,
    summary,
    reasoningChain,
    evidenceLinks,
    ruleMatches,
    policyMatches,
    narrativeExecutive: narratives.executive,
    narrativeTechnical: narratives.technical,
    narrativeOperator: narratives.operator,
    narrativeAuditor: narratives.auditor,
    narrativeDeveloperSummary: narratives.developerSummary,
    visualGraphs,
    confidence,
    evidenceCompleteness,
    contributingFactors: topContributingFactors(context),
    limitations,
    generatorVersion: GENERATOR_VERSION
  };
}

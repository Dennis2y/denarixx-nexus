import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskAssessment, RiskRuleDefinition } from "@denarixx/risk-models";
import type { DecisionAssessment, DecisionPolicyDefinition } from "@denarixx/decision-models";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary } from "@denarixx/incident-intelligence";
import { getRiskAssessment, listAllRules } from "@denarixx/risk-engine";
import { getDecisionAssessment, listAllPolicies } from "@denarixx/decision-engine";
import { getEventTimeline } from "@denarixx/operational-memory";
import { getCorrelationGroup } from "@denarixx/incident-intelligence";
import type { ExplanationSubjectType } from "@denarixx/explanation-models";

export interface ExplainabilityContext {
  subjectType: ExplanationSubjectType;
  risk: RiskAssessment;
  decision: DecisionAssessment | null;
  matchedRule: RiskRuleDefinition | null;
  correlationGroup: CorrelationGroupSummary | null;
  timelineEvents: StoredEvent[];
  matchedPolicies: DecisionPolicyDefinition[];
}

const TIMELINE_WINDOW_MINUTES = 60;
const TIMELINE_PAGE_SIZE = 50;

/**
 * Resolves the risk rule that produced a risk assessment, by reading the
 * ruleId already recorded on its rule_matched reasoningTrace step (see
 * @denarixx/risk-explanations) and cross-referencing the tenant's live
 * rule list. Returns null (not an error) when the rule was later
 * deleted - the explanation still explains the assessment using the
 * snapshotted riskType/category already on the trace step.
 */
async function resolveMatchedRule(db: NexusDb, tenant: TenantContext, risk: RiskAssessment): Promise<RiskRuleDefinition | null> {
  const ruleMatchedStep = risk.reasoningTrace.find((s) => s.kind === "rule_matched");
  const ruleId = ruleMatchedStep?.detail?.ruleId as string | undefined;
  if (!ruleId) return null;
  const rules = await listAllRules(db, tenant);
  return rules.find((r) => r.id === ruleId) ?? null;
}

/** Resolves the correlation group a risk assessment's evidence cites, if any. */
async function resolveCorrelationGroup(
  db: NexusDb,
  tenant: TenantContext,
  risk: RiskAssessment
): Promise<CorrelationGroupSummary | null> {
  const correlationEvidence = risk.supportingEvidence.find((e) => e.kind === "correlation");
  if (!correlationEvidence) return null;
  const detail = await getCorrelationGroup(db, tenant, correlationEvidence.refId);
  return detail?.group ?? null;
}

/** Resolves the decision policies a decision's policy_evaluated reasoningTrace step recorded as matched. */
async function resolveMatchedPolicies(
  db: NexusDb,
  tenant: TenantContext,
  decision: DecisionAssessment
): Promise<DecisionPolicyDefinition[]> {
  const policyStep = decision.reasoningTrace.find((s) => s.kind === "policy_evaluated");
  const matchedPolicyIds = (policyStep?.detail?.matchedPolicyIds as string[] | undefined) ?? [];
  if (matchedPolicyIds.length === 0) return [];
  const policies = await listAllPolicies(db, tenant);
  const idSet = new Set(matchedPolicyIds);
  return policies.filter((p) => idSet.has(p.id));
}

async function resolveTimelineEvents(db: NexusDb, tenant: TenantContext, risk: RiskAssessment): Promise<StoredEvent[]> {
  const result = await getEventTimeline(db, tenant, {
    systemId: risk.systemId,
    around: risk.createdAt,
    windowMinutes: TIMELINE_WINDOW_MINUTES,
    page: 1,
    pageSize: TIMELINE_PAGE_SIZE
  });
  return result.items;
}

/**
 * Gathers everything explainability needs for a risk-assessment
 * explanation: the risk assessment itself, the rule that produced it,
 * any correlation group its evidence cites, and a timeline window around
 * it. `decision`/`matchedPolicies` stay null/empty - a risk-assessment
 * explanation never reasons about a decision (see
 * @denarixx/reasoning-engine's buildReasoningChain doc comment).
 */
export async function gatherContextForRiskAssessment(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string
): Promise<ExplainabilityContext | null> {
  const risk = await getRiskAssessment(db, tenant, riskAssessmentId);
  if (!risk) return null;

  const [matchedRule, correlationGroup, timelineEvents] = await Promise.all([
    resolveMatchedRule(db, tenant, risk),
    resolveCorrelationGroup(db, tenant, risk),
    resolveTimelineEvents(db, tenant, risk)
  ]);

  return { subjectType: "risk_assessment", risk, decision: null, matchedRule, correlationGroup, timelineEvents, matchedPolicies: [] };
}

/**
 * Gathers everything explainability needs for a decision-assessment
 * explanation: the decision itself, its underlying risk assessment (and
 * everything gatherContextForRiskAssessment would gather for that risk),
 * and the decision policies its own policy_evaluated trace step recorded
 * as matched.
 */
export async function gatherContextForDecisionAssessment(
  db: NexusDb,
  tenant: TenantContext,
  decisionAssessmentId: string
): Promise<ExplainabilityContext | null> {
  const decision = await getDecisionAssessment(db, tenant, decisionAssessmentId);
  if (!decision) return null;

  const riskContext = await gatherContextForRiskAssessment(db, tenant, decision.riskAssessmentId);
  if (!riskContext) return null;

  const matchedPolicies = await resolveMatchedPolicies(db, tenant, decision);

  return { ...riskContext, subjectType: "decision_assessment", decision, matchedPolicies };
}

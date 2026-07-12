import type { schema } from "@denarixx/database";
import type {
  ExplainabilityReport,
  ReasoningChain,
  EvidenceLink as EvidenceLinkModel,
  RuleMatch,
  PolicyMatch,
  VisualGraph
} from "@denarixx/explanation-models";

export function toExplainabilityReport(row: typeof schema.explanations.$inferSelect): ExplainabilityReport {
  return {
    explanationId: row.id,
    tenantId: row.tenantId,
    subjectType: row.subjectType,
    riskAssessmentId: row.riskAssessmentId,
    decisionAssessmentId: row.decisionAssessmentId,
    systemId: row.systemId,
    entityId: row.entityId,
    generatedAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    summary: row.summary,
    reasoningChain: row.reasoningChain as ReasoningChain,
    evidenceLinks: row.evidenceLinks as EvidenceLinkModel[],
    ruleMatches: row.ruleMatches as RuleMatch[],
    policyMatches: row.policyMatches as PolicyMatch[],
    narrativeExecutive: row.narrativeExecutive,
    narrativeTechnical: row.narrativeTechnical,
    narrativeOperator: row.narrativeOperator,
    narrativeAuditor: row.narrativeAuditor,
    narrativeDeveloperSummary: row.narrativeDeveloperSummary,
    visualGraphs: row.visualGraphs as VisualGraph[],
    confidence: row.confidence,
    evidenceCompleteness: row.evidenceCompleteness,
    contributingFactors: row.contributingFactors,
    limitations: row.limitations,
    generatorVersion: row.generatorVersion
  };
}

export function toRuleMatchRow(row: typeof schema.ruleMatches.$inferSelect): RuleMatch {
  return {
    ruleId: row.ruleId,
    ruleName: row.ruleName,
    riskType: row.riskType,
    category: row.category,
    matched: row.matched,
    conditionSummary: row.conditionSummary
  };
}

export function toPolicyMatchRow(row: typeof schema.policyMatches.$inferSelect): PolicyMatch {
  return {
    policyId: row.policyId,
    policyName: row.policyName,
    effect: row.effect,
    matched: row.matched,
    blocked: row.blocked,
    requiredApprovalRoles: row.requiredApprovalRoles
  };
}

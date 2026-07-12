import type { schema } from "@denarixx/database";
import {
  riskRuleDefinitionSchema,
  type RiskRuleDefinition,
  type RiskAssessment,
  type RiskEvidenceItem,
  type RiskHistoryEntry,
  type ReasoningTraceStep
} from "@denarixx/risk-models";

/** Rules are internally written by this package only (via seeding), so a validation failure here means real data corruption, not a caller mistake - it throws rather than silently skipping. */
export function toRiskRuleDefinition(row: typeof schema.riskRules.$inferSelect): RiskRuleDefinition {
  const parsed = riskRuleDefinitionSchema.safeParse({
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    category: row.category,
    riskType: row.riskType,
    baseRiskLevel: row.baseRiskLevel,
    enabled: row.enabled,
    windowMinutes: row.windowMinutes,
    conditions: row.conditions,
    weightOverrides: row.weightOverrides ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
  if (!parsed.success) {
    throw new Error(`Corrupt risk_rules row ${row.id}: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function toRiskEvidenceItem(row: typeof schema.riskEvidence.$inferSelect): RiskEvidenceItem {
  return {
    id: row.id,
    riskId: row.riskId,
    tenantId: row.tenantId,
    kind: row.kind,
    refId: row.refId,
    description: row.description,
    value: row.value ?? undefined,
    weight: row.weight,
    createdAt: row.createdAt.toISOString()
  };
}

export function toRiskHistoryEntry(row: typeof schema.riskHistory.$inferSelect): RiskHistoryEntry {
  return {
    id: row.id,
    riskId: row.riskId,
    tenantId: row.tenantId,
    previousScore: row.previousScore,
    newScore: row.newScore,
    previousLevel: row.previousLevel,
    newLevel: row.newLevel,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    changeReason: row.changeReason,
    createdAt: row.createdAt.toISOString()
  };
}

export function toRiskAssessment(
  row: typeof schema.riskAssessments.$inferSelect,
  contributingEventPublicIds: string[],
  evidence: RiskEvidenceItem[]
): RiskAssessment {
  return {
    riskId: row.id,
    tenantId: row.tenantId,
    systemId: row.systemId,
    entityId: row.entityId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    riskType: row.riskType,
    category: row.category,
    riskLevel: row.riskLevel,
    riskScore: row.riskScore,
    confidence: row.confidence,
    status: row.status,
    summary: row.summary,
    recommendation: row.recommendation,
    supportingEvidence: evidence,
    contributingEvents: contributingEventPublicIds,
    reasoningTrace: row.reasoningTrace as ReasoningTraceStep[],
    affectedAssets: row.affectedAssets,
    affectedSystems: row.affectedSystems,
    affectedEntities: row.affectedEntities,
    nextEvaluationTime: row.nextEvaluationTime ? row.nextEvaluationTime.toISOString() : null
  };
}

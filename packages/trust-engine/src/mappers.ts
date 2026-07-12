import type { schema } from "@denarixx/database";
import type { TrustAssessment, TrustFactor, TrustConflict } from "@denarixx/trust-models";

export function toTrustAssessment(row: typeof schema.trustAssessments.$inferSelect): TrustAssessment {
  return {
    trustId: row.id,
    tenantId: row.tenantId,
    subjectType: row.subjectType,
    riskAssessmentId: row.riskAssessmentId,
    decisionAssessmentId: row.decisionAssessmentId,
    systemId: row.systemId,
    entityId: row.entityId,
    generatedAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    trustScore: row.trustScore,
    trustLevel: row.trustLevel,
    factors: row.factors as TrustFactor[],
    conflicts: row.conflicts as TrustConflict[],
    evidenceQuantity: row.evidenceQuantity,
    evidenceQualityScore: row.evidenceQualityScore,
    sourceReliabilityScore: row.sourceReliabilityScore,
    agreementScore: row.agreementScore,
    freshnessScore: row.freshnessScore,
    conflictPenalty: row.conflictPenalty,
    summary: row.summary,
    limitations: row.limitations,
    generatorVersion: row.generatorVersion
  };
}

export function toTrustFactorRow(row: typeof schema.trustFactors.$inferSelect): TrustFactor {
  return {
    dimension: row.dimension,
    rawValue: row.rawValue as number | string,
    normalized: row.normalized,
    weight: row.weight,
    contribution: row.contribution,
    rationale: row.rationale
  };
}

export function toTrustConflictRow(row: typeof schema.trustConflicts.$inferSelect): TrustConflict {
  return {
    id: `${row.type}:${row.id}`,
    type: row.type,
    severity: row.severity,
    description: row.description,
    sourceIds: row.sourceIds,
    detectedAt: row.detectedAt.toISOString()
  };
}

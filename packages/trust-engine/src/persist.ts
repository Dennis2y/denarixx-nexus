import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { TrustAssessment, TrustTenantConfig } from "@denarixx/trust-models";
import type { TrustContext } from "./context.js";
import { buildTrustAssessment } from "./build.js";
import { toTrustAssessment } from "./mappers.js";

/**
 * Transactionally upserts one TrustAssessment and its two child tables
 * (trust_factors, trust_conflicts) for a subject - keyed
 * one-active-row-per-(tenantId, subjectType, subjectId), the same
 * upsert-by-pattern convention `explanations` established in Phase 6.
 * Child rows are fully replaced on each generation, mirroring
 * reasoning_steps'/evidence_links' "safe to replace wholesale each time"
 * convention. Also sets `trustedAt` on the underlying risk/decision
 * assessment - the background worker's queue signal, exactly mirroring
 * `explainedAt`'s role for Phase 6.
 */
export async function generateAndPersistTrustAssessment(
  db: NexusDb,
  tenant: TenantContext,
  context: TrustContext,
  now: string,
  config: TrustTenantConfig
): Promise<TrustAssessment> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.trustAssessments)
      .where(
        and(
          eq(schema.trustAssessments.tenantId, tenant.tenantId),
          eq(schema.trustAssessments.subjectType, context.subjectType),
          eq(schema.trustAssessments.subjectId, context.subjectId)
        )
      );

    const trustId = existing?.id ?? randomUUID();
    const assessment = buildTrustAssessment(context, trustId, now, config);

    const values = {
      tenantId: tenant.tenantId,
      subjectType: assessment.subjectType,
      subjectId: context.subjectId,
      riskAssessmentId: assessment.riskAssessmentId,
      decisionAssessmentId: assessment.decisionAssessmentId,
      systemId: assessment.systemId,
      entityId: assessment.entityId,
      trustScore: assessment.trustScore,
      trustLevel: assessment.trustLevel,
      factors: assessment.factors,
      conflicts: assessment.conflicts,
      evidenceQuantity: assessment.evidenceQuantity,
      evidenceQualityScore: assessment.evidenceQualityScore,
      sourceReliabilityScore: assessment.sourceReliabilityScore,
      agreementScore: assessment.agreementScore,
      freshnessScore: assessment.freshnessScore,
      conflictPenalty: assessment.conflictPenalty,
      summary: assessment.summary,
      limitations: assessment.limitations,
      generatorVersion: assessment.generatorVersion
    };

    let trustAssessmentRowId: string;
    if (existing) {
      const [updated] = await tx
        .update(schema.trustAssessments)
        .set({ ...values, updatedAt: new Date(now) })
        .where(eq(schema.trustAssessments.id, existing.id))
        .returning();
      trustAssessmentRowId = updated!.id;
    } else {
      const [inserted] = await tx
        .insert(schema.trustAssessments)
        .values({ id: trustId, ...values })
        .returning();
      trustAssessmentRowId = inserted!.id;
    }

    await tx.delete(schema.trustFactors).where(eq(schema.trustFactors.trustAssessmentId, trustAssessmentRowId));
    if (assessment.factors.length > 0) {
      await tx.insert(schema.trustFactors).values(
        assessment.factors.map((factor) => ({
          trustAssessmentId: trustAssessmentRowId,
          tenantId: tenant.tenantId,
          dimension: factor.dimension,
          rawValue: factor.rawValue,
          normalized: factor.normalized,
          weight: factor.weight,
          contribution: factor.contribution,
          rationale: factor.rationale
        }))
      );
    }

    await tx.delete(schema.trustConflicts).where(eq(schema.trustConflicts.trustAssessmentId, trustAssessmentRowId));
    if (assessment.conflicts.length > 0) {
      await tx.insert(schema.trustConflicts).values(
        assessment.conflicts.map((conflict) => ({
          trustAssessmentId: trustAssessmentRowId,
          tenantId: tenant.tenantId,
          type: conflict.type,
          severity: conflict.severity,
          description: conflict.description,
          sourceIds: conflict.sourceIds,
          detectedAt: new Date(conflict.detectedAt)
        }))
      );
    }

    if (context.subjectType === "risk_assessment") {
      await tx.update(schema.riskAssessments).set({ trustedAt: new Date(now) }).where(eq(schema.riskAssessments.id, context.subjectId));
    } else {
      await tx
        .update(schema.decisionAssessments)
        .set({ trustedAt: new Date(now) })
        .where(eq(schema.decisionAssessments.id, context.subjectId));
    }

    const [finalRow] = await tx.select().from(schema.trustAssessments).where(eq(schema.trustAssessments.id, trustAssessmentRowId));
    return toTrustAssessment(finalRow!);
  });
}

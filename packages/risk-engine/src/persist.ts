import { eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import {
  DEFAULT_RISK_SCORING_WEIGHTS,
  DEFAULT_RISK_LEVEL_THRESHOLDS,
  DEFAULT_CRITICALITY_MULTIPLIERS,
  type RiskAssessment,
  type RiskLevel,
  type RiskStatus
} from "@denarixx/risk-models";
import type { RuleEvaluationResult } from "@denarixx/risk-rules";
import { computeRiskScore } from "@denarixx/risk-scoring";
import { buildReasoningTrace, buildSummary, buildRecommendation } from "@denarixx/risk-explanations";
import type { RiskEvaluationContext } from "./context.js";
import { findActiveAssessment, countHistoricalOccurrences, countRecurrences, countActiveOverlap } from "./counts.js";
import { buildEvidenceItems } from "./evidenceBuilder.js";
import { toRiskAssessment, toRiskEvidenceItem } from "./mappers.js";
import { resolvePublicEventIds } from "./internalIds.js";

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

/**
 * The single transactional write path for one matched rule against one
 * evaluation context. Finds (or creates) the tenant's *active* assessment
 * for this exact (systemId, entityId, riskType) triple, recomputes its
 * score/level/confidence/explanation from scratch using fresh counts, and
 * appends exactly one risk_history row and this pass's risk_evidence
 * rows. Never deletes or overwrites prior evidence/history - both are
 * append-only.
 */
export async function persistMatchedRule(
  db: NexusDb,
  tenant: TenantContext,
  ruleResult: RuleEvaluationResult,
  context: RiskEvaluationContext,
  now: string
): Promise<RiskAssessment> {
  const { event, groupEvents, groupId, groupEventInternalIds, system } = context;
  const systemId = event.systemId;
  const entityId = event.entityId;
  const riskType = ruleResult.rule.riskType;

  return db.transaction(async (tx) => {
    const existing = await findActiveAssessment(tx, tenant, systemId, entityId, riskType);

    const [recurrenceCount, historicalOccurrenceCount, activeOverlapCount] = await Promise.all([
      countRecurrences(tx, existing?.id ?? null),
      countHistoricalOccurrences(tx, tenant, systemId, entityId, riskType),
      countActiveOverlap(tx, tenant, systemId, existing?.id ?? null)
    ]);

    const evidenceReliabilities = groupEvents.flatMap((e) => e.evidence.map((ev) => ev.reliabilityScore));
    const weights = { ...DEFAULT_RISK_SCORING_WEIGHTS, ...ruleResult.rule.weightOverrides };

    const scoring = computeRiskScore(
      {
        severity: event.severity,
        frequencyCount: groupEvents.length,
        recurrenceCount,
        occurredAt: event.occurredAt,
        now,
        correlationGroupSize: groupEvents.length,
        evidenceReliabilities,
        systemCriticality: system?.criticality ?? "standard",
        criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
        historicalOccurrenceCount,
        activeIncidentOverlapCount: activeOverlapCount
      },
      weights,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );

    const draftEvidence = buildEvidenceItems({ event, groupEvents, groupId, conditionTrace: ruleResult.trace });
    const draftEvidenceForExplanation = draftEvidence.map((d, i) => ({
      id: `draft-${i}`,
      riskId: existing?.id ?? "pending",
      tenantId: tenant.tenantId,
      kind: d.kind,
      refId: d.refId,
      description: d.description,
      value: d.value,
      weight: d.weight,
      createdAt: now
    }));

    const explanationInput = {
      rule: ruleResult.rule,
      conditionTrace: ruleResult.trace,
      scoring,
      evidence: draftEvidenceForExplanation,
      systemId,
      entityId
    };
    const reasoningTrace = buildReasoningTrace(explanationInput);
    const summary = buildSummary(explanationInput);
    const recommendation = buildRecommendation(explanationInput);

    const affectedSystems = unique(groupEvents.map((e) => e.systemId));
    const affectedEntities = unique(groupEvents.map((e) => e.entityId).filter((v): v is string => Boolean(v)));
    // "Asset" has no dedicated concept elsewhere in the schema yet - deviceId is the closest existing notion of a physical/logical asset, so it is used here, documented explicitly (see docs/architecture.md).
    const affectedAssets = unique(groupEvents.map((e) => e.deviceId).filter((v): v is string => Boolean(v)));

    const nextEvaluationTime = new Date(new Date(now).getTime() + ruleResult.rule.windowMinutes * 60_000);

    let riskRowId: string;
    let previous: { score: number; level: RiskLevel; status: RiskStatus } | null = null;
    let changeReason: string;

    if (existing) {
      previous = { score: existing.riskScore, level: existing.riskLevel, status: existing.status };
      const [updated] = await tx
        .update(schema.riskAssessments)
        .set({
          riskLevel: scoring.level,
          riskScore: scoring.score,
          confidence: scoring.confidence,
          summary,
          recommendation,
          contributingEventIds: unique([...existing.contributingEventIds, ...groupEventInternalIds]),
          correlationGroupId: groupId,
          reasoningTrace,
          affectedAssets: unique([...existing.affectedAssets, ...affectedAssets]),
          affectedSystems: unique([...existing.affectedSystems, ...affectedSystems]),
          affectedEntities: unique([...existing.affectedEntities, ...affectedEntities]),
          nextEvaluationTime,
          updatedAt: new Date(now)
        })
        .where(eq(schema.riskAssessments.id, existing.id))
        .returning();
      riskRowId = updated!.id;
      changeReason = `Re-evaluated on event ${event.eventId}; rule "${ruleResult.rule.name}" still matched.`;
    } else {
      const [inserted] = await tx
        .insert(schema.riskAssessments)
        .values({
          tenantId: tenant.tenantId,
          systemId,
          entityId,
          riskType,
          category: ruleResult.rule.category,
          riskLevel: scoring.level,
          riskScore: scoring.score,
          confidence: scoring.confidence,
          status: "active",
          summary,
          recommendation,
          contributingEventIds: groupEventInternalIds,
          correlationGroupId: groupId,
          reasoningTrace,
          affectedAssets,
          affectedSystems,
          affectedEntities,
          nextEvaluationTime
        })
        .returning();
      riskRowId = inserted!.id;
      changeReason = `Created from event ${event.eventId} matching rule "${ruleResult.rule.name}".`;
    }

    await tx.insert(schema.riskHistory).values({
      riskId: riskRowId,
      tenantId: tenant.tenantId,
      previousScore: previous?.score ?? null,
      newScore: scoring.score,
      previousLevel: previous?.level ?? null,
      newLevel: scoring.level,
      previousStatus: previous?.status ?? null,
      newStatus: "active",
      changeReason
    });

    if (draftEvidence.length > 0) {
      await tx.insert(schema.riskEvidence).values(
        draftEvidence.map((d) => ({
          riskId: riskRowId,
          tenantId: tenant.tenantId,
          kind: d.kind,
          refId: d.refId,
          description: d.description,
          value: d.value ?? null,
          weight: d.weight
        }))
      );
    }

    const [finalRow] = await tx.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.id, riskRowId));
    const allEvidenceRows = await tx.select().from(schema.riskEvidence).where(eq(schema.riskEvidence.riskId, riskRowId));
    const publicEvidence = allEvidenceRows.map(toRiskEvidenceItem);
    const publicEventIds = await resolvePublicEventIds(tx, finalRow!.contributingEventIds);

    return toRiskAssessment(finalRow!, publicEventIds, publicEvidence);
  });
}

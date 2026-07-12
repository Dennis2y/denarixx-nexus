import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { ExplainabilityReport } from "@denarixx/explanation-models";
import type { ExplainabilityContext } from "./context.js";
import { buildExplainabilityReport } from "./build.js";
import { toExplainabilityReport } from "./mappers.js";

/**
 * Transactionally upserts one ExplainabilityReport and its six child
 * tables (reasoning_steps, evidence_links, rule_matches, policy_matches,
 * decision_traces, risk_traces) for a subject - keyed one-active-row-per
 * (tenantId, subjectType, subjectId), the same upsert-by-pattern
 * convention risk_assessments/decision_assessments use. Child rows are
 * fully replaced on each generation (the explanations row's own jsonb
 * columns are the fast-read source of truth; child tables mirror them
 * for per-row querying - see explanations.ts's own schema doc comment),
 * mirroring decision_options' "safe to replace wholesale each time"
 * convention.
 */
export async function generateAndPersistExplanation(
  db: NexusDb,
  tenant: TenantContext,
  context: ExplainabilityContext,
  now: string
): Promise<ExplainabilityReport> {
  const subjectId = context.subjectType === "risk_assessment" ? context.risk.riskId : context.decision!.decisionId;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.explanations)
      .where(
        and(
          eq(schema.explanations.tenantId, tenant.tenantId),
          eq(schema.explanations.subjectType, context.subjectType),
          eq(schema.explanations.subjectId, subjectId)
        )
      );

    const explanationId = existing?.id ?? randomUUID();
    const report = buildExplainabilityReport(context, explanationId, now);

    const values = {
      tenantId: tenant.tenantId,
      subjectType: report.subjectType,
      subjectId,
      riskAssessmentId: report.riskAssessmentId,
      decisionAssessmentId: report.decisionAssessmentId,
      systemId: report.systemId,
      entityId: report.entityId,
      summary: report.summary,
      narrativeExecutive: report.narrativeExecutive,
      narrativeTechnical: report.narrativeTechnical,
      narrativeOperator: report.narrativeOperator,
      narrativeAuditor: report.narrativeAuditor,
      narrativeDeveloperSummary: report.narrativeDeveloperSummary,
      reasoningChain: report.reasoningChain,
      evidenceLinks: report.evidenceLinks,
      ruleMatches: report.ruleMatches,
      policyMatches: report.policyMatches,
      visualGraphs: report.visualGraphs,
      confidence: report.confidence,
      evidenceCompleteness: report.evidenceCompleteness,
      contributingFactors: report.contributingFactors,
      limitations: report.limitations,
      generatorVersion: report.generatorVersion
    };

    let explanationRowId: string;
    if (existing) {
      const [updated] = await tx
        .update(schema.explanations)
        .set({ ...values, updatedAt: new Date(now) })
        .where(eq(schema.explanations.id, existing.id))
        .returning();
      explanationRowId = updated!.id;
    } else {
      const [inserted] = await tx
        .insert(schema.explanations)
        .values({ id: explanationId, ...values })
        .returning();
      explanationRowId = inserted!.id;
    }

    await tx.delete(schema.reasoningSteps).where(eq(schema.reasoningSteps.explanationId, explanationRowId));
    // evidenceIdToStepRowId maps each evidence link's public id (e.g. "risk_rule:rule-14") to the real
    // reasoning_steps row id that cites it, so evidence_links.reasoning_step_id can be set correctly below -
    // reads.ts's getReasoningStepsList inverts this same join to reconstruct each step's evidenceIds on read.
    const evidenceIdToStepRowId = new Map<string, string>();
    if (report.reasoningChain.length > 0) {
      const insertedSteps = await tx
        .insert(schema.reasoningSteps)
        .values(
          report.reasoningChain.map((step) => ({
            explanationId: explanationRowId,
            tenantId: tenant.tenantId,
            stepOrder: step.stepIndex,
            traceType: step.traceType,
            description: step.description,
            sourceId: step.sourceId,
            occurredAt: step.occurredAt ? new Date(step.occurredAt) : null,
            detail: step.detail
          }))
        )
        .returning({ id: schema.reasoningSteps.id, stepOrder: schema.reasoningSteps.stepOrder });
      const stepRowIdByOrder = new Map(insertedSteps.map((row) => [row.stepOrder, row.id]));
      for (const step of report.reasoningChain) {
        const rowId = stepRowIdByOrder.get(step.stepIndex);
        if (!rowId) continue;
        for (const evidenceId of step.evidenceIds) {
          if (!evidenceIdToStepRowId.has(evidenceId)) evidenceIdToStepRowId.set(evidenceId, rowId);
        }
      }
    }

    await tx.delete(schema.evidenceLinks).where(eq(schema.evidenceLinks.explanationId, explanationRowId));
    if (report.evidenceLinks.length > 0) {
      await tx.insert(schema.evidenceLinks).values(
        report.evidenceLinks.map((link) => ({
          explanationId: explanationRowId,
          tenantId: tenant.tenantId,
          reasoningStepId: evidenceIdToStepRowId.get(link.id) ?? null,
          sourceType: link.sourceType,
          sourceId: link.sourceId,
          description: link.description,
          value: link.value,
          capturedAt: new Date(link.capturedAt)
        }))
      );
    }

    await tx.delete(schema.ruleMatches).where(eq(schema.ruleMatches.explanationId, explanationRowId));
    if (report.ruleMatches.length > 0) {
      await tx.insert(schema.ruleMatches).values(
        report.ruleMatches.map((match) => ({
          explanationId: explanationRowId,
          tenantId: tenant.tenantId,
          ruleId: match.ruleId,
          ruleName: match.ruleName,
          riskType: match.riskType,
          category: match.category,
          matched: match.matched,
          conditionSummary: match.conditionSummary
        }))
      );
    }

    await tx.delete(schema.policyMatches).where(eq(schema.policyMatches.explanationId, explanationRowId));
    if (report.policyMatches.length > 0) {
      await tx.insert(schema.policyMatches).values(
        report.policyMatches.map((match) => ({
          explanationId: explanationRowId,
          tenantId: tenant.tenantId,
          policyId: match.policyId,
          policyName: match.policyName,
          effect: match.effect as (typeof schema.policyMatches.$inferInsert)["effect"],
          matched: match.matched,
          blocked: match.blocked,
          requiredApprovalRoles: match.requiredApprovalRoles
        }))
      );
    }

    await tx.delete(schema.riskTraces).where(eq(schema.riskTraces.explanationId, explanationRowId));
    if (context.risk.reasoningTrace.length > 0) {
      await tx.insert(schema.riskTraces).values(
        context.risk.reasoningTrace.map((step, i) => ({
          explanationId: explanationRowId,
          tenantId: tenant.tenantId,
          riskAssessmentId: context.risk.riskId,
          stepOrder: i,
          stepKind: step.kind,
          description: step.description
        }))
      );
    }

    await tx.delete(schema.decisionTraces).where(eq(schema.decisionTraces.explanationId, explanationRowId));
    if (context.decision && context.decision.reasoningTrace.length > 0) {
      const decisionId = context.decision.decisionId;
      await tx.insert(schema.decisionTraces).values(
        context.decision.reasoningTrace.map((step, i) => ({
          explanationId: explanationRowId,
          tenantId: tenant.tenantId,
          decisionAssessmentId: decisionId,
          stepOrder: i,
          stepKind: step.kind,
          description: step.description
        }))
      );
    }

    if (context.subjectType === "risk_assessment") {
      await tx.update(schema.riskAssessments).set({ explainedAt: new Date(now) }).where(eq(schema.riskAssessments.id, context.risk.riskId));
    } else {
      await tx
        .update(schema.decisionAssessments)
        .set({ explainedAt: new Date(now) })
        .where(eq(schema.decisionAssessments.id, context.decision!.decisionId));
    }

    const [finalRow] = await tx.select().from(schema.explanations).where(eq(schema.explanations.id, explanationRowId));
    return toExplainabilityReport(finalRow!);
  });
}

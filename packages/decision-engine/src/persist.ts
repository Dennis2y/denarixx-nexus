import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { DEFAULT_DECISION_TENANT_CONFIG, type DecisionAssessment, type DecisionStatus, type TradeOffAnalysis } from "@denarixx/decision-models";
import { rankCandidates, toDecisionOption, getDecisionTypeProfile, type RankingContext } from "@denarixx/decision-ranking";
import type { DecisionEvaluationContext } from "./context.js";
import { generateCandidateDecisionTypes } from "./candidates.js";
import { buildCandidate } from "./buildCandidate.js";
import { listEnabledPolicies } from "./policies.js";
import { buildDecisionReasoningTrace, buildDecisionEvidence } from "./reasoning.js";
import { derivePriority } from "./priority.js";
import { getRollbackStrategy, buildExecutionConstraints } from "./rollback.js";
import { deriveBusinessPriority, deriveTimeSensitivity } from "./businessFactors.js";
import { toDecisionAssessment } from "./mappers.js";

async function markRiskDecisionEvaluated(db: NexusDb, riskId: string, now: string): Promise<void> {
  await db.update(schema.riskAssessments).set({ decisionEvaluatedAt: new Date(now) }).where(eq(schema.riskAssessments.id, riskId));
}

/**
 * The full evaluate-and-persist pipeline for one risk assessment:
 * generate candidates, run tenant decision policies against each, rank
 * the policy-compliant survivors, and transactionally write the result.
 *
 * Policy list and historical-effectiveness lookups happen before the
 * transaction starts (a documented, acceptable read-then-write window
 * for this deterministic-scoring workload - policies rarely change
 * concurrently with an in-flight evaluation); the actual find-existing/
 * insert-or-update/history/options/approvals/mark-evaluated sequence is
 * fully transactional, mirroring @denarixx/risk-engine's persistMatchedRule.
 *
 * Never silently overwrites a decision_assessments row whose status is
 * already "approved" or "executed" - see decision_assessments' own
 * schema doc comment for why. A materially different re-evaluation in
 * that case is recorded as a decision_history entry only, leaving the
 * approved/executed row itself untouched.
 */
export async function evaluateAndPersistDecision(
  db: NexusDb,
  tenant: TenantContext,
  context: DecisionEvaluationContext,
  now: string
): Promise<DecisionAssessment> {
  const { riskAssessment, system, maintenanceWindows } = context;

  const candidateTypes = generateCandidateDecisionTypes(riskAssessment.riskLevel);
  const policies = await listEnabledPolicies(db, tenant);
  const policyContextBase = { riskAssessment, system, now, maintenanceWindows };

  const built = await Promise.all(
    candidateTypes.map((decisionType) => buildCandidate(db, tenant, decisionType, riskAssessment, policies, policyContextBase))
  );

  const blocked = built.filter((b) => b.policyOutcome.blocked);
  const survivors = built.filter((b) => !b.policyOutcome.blocked);

  if (survivors.length < 2) {
    throw new Error(
      `Decision evaluation for risk assessment ${riskAssessment.riskId} produced fewer than 2 policy-compliant candidates (${survivors.length} of ${candidateTypes.length}) - check tenant decision policies for over-broad block rules.`
    );
  }

  const rankingContext: RankingContext = {
    weights: DEFAULT_DECISION_TENANT_CONFIG.weights,
    preferences: DEFAULT_DECISION_TENANT_CONFIG.preferences,
    businessPriority: deriveBusinessPriority(system?.criticality),
    timeSensitivity: deriveTimeSensitivity(riskAssessment.riskLevel)
  };

  const ranked = rankCandidates(
    survivors.map((b) => b.candidate),
    rankingContext
  );

  const winner = ranked[0]!;
  const winnerBuilt = survivors.find((b) => b.candidate.decisionType === winner.candidate.decisionType)!;
  const winningPolicyOutcome = winnerBuilt.policyOutcome;
  const matchedPolicies = policies.filter((p) => winningPolicyOutcome.results.some((r) => r.policy.id === p.id && r.matched));

  const recommendedAction = toDecisionOption(winner);
  const alternativeActions = ranked.slice(1).map(toDecisionOption);
  const tradeOffAnalysis: TradeOffAnalysis = ranked.map((r) => ({
    decisionType: r.candidate.decisionType,
    pros: r.candidate.pros,
    cons: r.candidate.cons
  }));

  const reasoningTrace = buildDecisionReasoningTrace({
    riskAssessment,
    candidateDecisionTypes: candidateTypes,
    blockedDecisionTypes: blocked.map((b) => b.candidate.decisionType),
    ranked,
    winningPolicyOutcome,
    matchedPolicies
  });
  const supportingEvidence = buildDecisionEvidence(riskAssessment, matchedPolicies);

  const priority = derivePriority(riskAssessment.riskLevel, winningPolicyOutcome.priorityDelta, winner.rankScore);
  const decisionStatus: DecisionStatus = winningPolicyOutcome.requiredApprovals.length > 0 ? "pending_approval" : "proposed";
  const profile = getDecisionTypeProfile(winner.candidate.decisionType);
  const rollbackStrategy = getRollbackStrategy(winner.candidate.decisionType);
  const executionConstraints = buildExecutionConstraints(winner.candidate.decisionType, profile);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.decisionAssessments)
      .where(and(eq(schema.decisionAssessments.tenantId, tenant.tenantId), eq(schema.decisionAssessments.riskAssessmentId, riskAssessment.riskId)));

    if (existing && (existing.decisionStatus === "approved" || existing.decisionStatus === "executed")) {
      if (existing.decisionType !== winner.candidate.decisionType || existing.decisionScore !== winner.rankScore) {
        await tx.insert(schema.decisionHistory).values({
          decisionId: existing.id,
          tenantId: tenant.tenantId,
          previousStatus: existing.decisionStatus,
          newStatus: existing.decisionStatus,
          previousDecisionType: existing.decisionType,
          newDecisionType: winner.candidate.decisionType,
          previousScore: existing.decisionScore,
          newScore: winner.rankScore,
          changeReason: `Re-evaluation produced a different recommendation ("${winner.candidate.decisionType}", score ${winner.rankScore}) while the existing decision is already ${existing.decisionStatus} - the approved/executed decision was left untouched; this recommendation was recorded as superseded.`,
          actor: "system:decision-engine"
        });
      }
      await markRiskDecisionEvaluated(tx, riskAssessment.riskId, now);
      return toDecisionAssessment(existing);
    }

    let decisionRowId: string;
    let previous: { status: DecisionStatus; decisionType: string; score: number } | null = null;

    if (existing) {
      previous = { status: existing.decisionStatus, decisionType: existing.decisionType, score: existing.decisionScore };
      const [updated] = await tx
        .update(schema.decisionAssessments)
        .set({
          systemId: riskAssessment.systemId,
          entityId: riskAssessment.entityId,
          decisionType: winner.candidate.decisionType,
          decisionStatus,
          decisionScore: winner.rankScore,
          confidence: winner.candidate.confidence,
          priority,
          recommendedAction,
          alternativeActions,
          reasoningTrace,
          supportingEvidence,
          tradeOffAnalysis,
          estimatedImpact: recommendedAction.estimatedImpact,
          estimatedCost: recommendedAction.estimatedCost,
          estimatedBenefit: recommendedAction.estimatedBenefit,
          estimatedRiskReduction: recommendedAction.estimatedRiskReduction,
          requiredApprovals: winningPolicyOutcome.requiredApprovals,
          rollbackStrategy,
          executionConstraints,
          updatedAt: new Date(now)
        })
        .where(eq(schema.decisionAssessments.id, existing.id))
        .returning();
      decisionRowId = updated!.id;
    } else {
      const [inserted] = await tx
        .insert(schema.decisionAssessments)
        .values({
          tenantId: tenant.tenantId,
          systemId: riskAssessment.systemId,
          entityId: riskAssessment.entityId,
          riskAssessmentId: riskAssessment.riskId,
          decisionType: winner.candidate.decisionType,
          decisionStatus,
          decisionScore: winner.rankScore,
          confidence: winner.candidate.confidence,
          priority,
          recommendedAction,
          alternativeActions,
          reasoningTrace,
          supportingEvidence,
          tradeOffAnalysis,
          estimatedImpact: recommendedAction.estimatedImpact,
          estimatedCost: recommendedAction.estimatedCost,
          estimatedBenefit: recommendedAction.estimatedBenefit,
          estimatedRiskReduction: recommendedAction.estimatedRiskReduction,
          requiredApprovals: winningPolicyOutcome.requiredApprovals,
          rollbackStrategy,
          executionConstraints
        })
        .returning();
      decisionRowId = inserted!.id;
    }

    await tx.insert(schema.decisionHistory).values({
      decisionId: decisionRowId,
      tenantId: tenant.tenantId,
      previousStatus: previous?.status ?? null,
      newStatus: decisionStatus,
      previousDecisionType: previous?.decisionType ?? null,
      newDecisionType: winner.candidate.decisionType,
      previousScore: previous?.score ?? null,
      newScore: winner.rankScore,
      changeReason: existing
        ? `Re-evaluated from risk assessment ${riskAssessment.riskId}; recommendation ${previous?.decisionType === winner.candidate.decisionType ? "reaffirmed" : "changed"}.`
        : `Created from risk assessment ${riskAssessment.riskId}.`,
      actor: "system:decision-engine"
    });

    // decision_options reflects only the latest evaluation's full candidate set (decision_history is the append-only audit trail of change over time) - safe to replace wholesale each time.
    await tx.delete(schema.decisionOptions).where(eq(schema.decisionOptions.decisionId, decisionRowId));
    await tx.insert(schema.decisionOptions).values(
      ranked.map((r) => {
        const option = toDecisionOption(r);
        return {
          decisionId: decisionRowId,
          tenantId: tenant.tenantId,
          decisionType: option.decisionType,
          description: option.description,
          pros: option.pros,
          cons: option.cons,
          estimatedImpact: option.estimatedImpact,
          estimatedCost: option.estimatedCost,
          estimatedBenefit: option.estimatedBenefit,
          estimatedRiskReduction: option.estimatedRiskReduction,
          policyCompliant: option.policyCompliant,
          requiredApprovals: option.requiredApprovals,
          rankScore: option.rankScore,
          rank: option.rank,
          isRecommended: option.isRecommended
        };
      })
    );

    // Reconcile required-approval rows: add any newly-required role as pending. Never mutate an already-recorded approval's disposition here - that is resolveDecisionApproval's job only.
    if (winningPolicyOutcome.requiredApprovals.length > 0) {
      const existingApprovals = await tx.select().from(schema.decisionApprovals).where(eq(schema.decisionApprovals.decisionId, decisionRowId));
      const existingRoles = new Set(existingApprovals.map((a) => a.role));
      const newApprovals = winningPolicyOutcome.requiredApprovals.filter((a) => !existingRoles.has(a.role));
      if (newApprovals.length > 0) {
        await tx.insert(schema.decisionApprovals).values(
          newApprovals.map((a) => ({ decisionId: decisionRowId, tenantId: tenant.tenantId, role: a.role, status: "pending" as const }))
        );
      }
    }

    await markRiskDecisionEvaluated(tx, riskAssessment.riskId, now);

    const [finalRow] = await tx.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.id, decisionRowId));
    return toDecisionAssessment(finalRow!);
  });
}

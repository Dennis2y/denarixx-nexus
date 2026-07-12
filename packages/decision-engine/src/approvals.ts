import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionApproval, ApprovalStatus } from "@denarixx/decision-models";
import { toDecisionApproval } from "./mappers.js";

/** Returns null (not an empty array) when the decision itself doesn't exist or belongs to another tenant. */
export async function listDecisionApprovals(db: NexusDb, tenant: TenantContext, decisionId: string): Promise<DecisionApproval[] | null> {
  const [decision] = await db
    .select({ id: schema.decisionAssessments.id })
    .from(schema.decisionAssessments)
    .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));
  if (!decision) return null;

  const rows = await db
    .select()
    .from(schema.decisionApprovals)
    .where(eq(schema.decisionApprovals.decisionId, decisionId))
    .orderBy(schema.decisionApprovals.createdAt);
  return rows.map(toDecisionApproval);
}

export interface ResolveApprovalInput {
  status: Exclude<ApprovalStatus, "pending">;
  comment?: string | null;
  apiKeyId: string;
}

/**
 * Resolves one required-approval slot (approve or reject) and propagates
 * the effect onto the parent decision: any single rejection immediately
 * rejects the whole decision (a decision is only as approved as its
 * least-approved required approval); the decision only moves to
 * "approved" once every required approval slot has been approved. Every
 * transition writes a decision_history row with actor "api_key:<id>",
 * matching operational-memory's audit_logs actor convention.
 *
 * Returns null if the approval (or its parent decision) doesn't exist for
 * this tenant. Throws if the approval has already been resolved - an
 * approval decision, once made, is not silently overwritten (same
 * approval-integrity principle as decision_assessments' own status
 * guard).
 */
export async function resolveDecisionApproval(
  db: NexusDb,
  tenant: TenantContext,
  decisionId: string,
  approvalId: string,
  input: ResolveApprovalInput,
  now: string
): Promise<DecisionApproval | null> {
  return db.transaction(async (tx) => {
    const [approval] = await tx
      .select()
      .from(schema.decisionApprovals)
      .where(
        and(
          eq(schema.decisionApprovals.id, approvalId),
          eq(schema.decisionApprovals.decisionId, decisionId),
          eq(schema.decisionApprovals.tenantId, tenant.tenantId)
        )
      );
    if (!approval) return null;

    if (approval.status !== "pending") {
      throw new Error(`Approval ${approvalId} has already been resolved (status: ${approval.status}) and cannot be resolved again.`);
    }

    const [updatedApproval] = await tx
      .update(schema.decisionApprovals)
      .set({ status: input.status, comment: input.comment ?? null, apiKeyId: input.apiKeyId, updatedAt: new Date(now) })
      .where(eq(schema.decisionApprovals.id, approvalId))
      .returning();

    const [decision] = await tx
      .select()
      .from(schema.decisionAssessments)
      .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));

    if (decision) {
      const allApprovals = await tx.select().from(schema.decisionApprovals).where(eq(schema.decisionApprovals.decisionId, decisionId));
      const anyRejected = allApprovals.some((a) => a.status === "rejected");
      const allApproved = allApprovals.every((a) => a.status === "approved");

      const nextStatus = anyRejected ? "rejected" : allApproved ? "approved" : decision.decisionStatus;

      if (nextStatus !== decision.decisionStatus) {
        await tx
          .update(schema.decisionAssessments)
          .set({ decisionStatus: nextStatus, updatedAt: new Date(now) })
          .where(eq(schema.decisionAssessments.id, decisionId));

        await tx.insert(schema.decisionHistory).values({
          decisionId,
          tenantId: tenant.tenantId,
          previousStatus: decision.decisionStatus,
          newStatus: nextStatus,
          previousDecisionType: decision.decisionType,
          newDecisionType: decision.decisionType,
          previousScore: decision.decisionScore,
          newScore: decision.decisionScore,
          changeReason:
            nextStatus === "rejected"
              ? `Approval role "${approval.role}" was rejected${input.comment ? `: ${input.comment}` : "."}`
              : `All required approvals (${allApprovals.map((a) => a.role).join(", ")}) were approved.`,
          actor: `api_key:${input.apiKeyId}`
        });
      }
    }

    return toDecisionApproval(updatedApproval!);
  });
}

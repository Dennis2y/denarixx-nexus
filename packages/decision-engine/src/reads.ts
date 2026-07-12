import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext, PaginatedResult, PaginationParams } from "@denarixx/shared-types";
import type { DecisionAssessment, DecisionHistoryEntry, DecisionOption, DecisionStatus, DecisionPriority } from "@denarixx/decision-models";
import { toDecisionAssessment, toDecisionOptionFromRow, toDecisionHistoryEntry } from "./mappers.js";

export async function getDecisionAssessment(db: NexusDb, tenant: TenantContext, decisionId: string): Promise<DecisionAssessment | null> {
  const [row] = await db
    .select()
    .from(schema.decisionAssessments)
    .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));
  if (!row) return null;
  return toDecisionAssessment(row);
}

export interface ListDecisionAssessmentsParams extends PaginationParams {
  decisionStatus?: DecisionStatus;
  decisionType?: string;
  priority?: DecisionPriority;
  systemId?: string;
  entityId?: string;
  riskAssessmentId?: string;
}

export async function listDecisionAssessments(
  db: NexusDb,
  tenant: TenantContext,
  params: ListDecisionAssessmentsParams
): Promise<PaginatedResult<DecisionAssessment>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));

  const conditions = [eq(schema.decisionAssessments.tenantId, tenant.tenantId)];
  if (params.decisionStatus) conditions.push(eq(schema.decisionAssessments.decisionStatus, params.decisionStatus));
  if (params.decisionType) conditions.push(eq(schema.decisionAssessments.decisionType, params.decisionType));
  if (params.priority) conditions.push(eq(schema.decisionAssessments.priority, params.priority));
  if (params.systemId) conditions.push(eq(schema.decisionAssessments.systemId, params.systemId));
  if (params.entityId) conditions.push(eq(schema.decisionAssessments.entityId, params.entityId));
  if (params.riskAssessmentId) conditions.push(eq(schema.decisionAssessments.riskAssessmentId, params.riskAssessmentId));
  const where = and(...conditions);

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.decisionAssessments).where(where);
  const totalItems = countRows[0]?.count ?? 0;

  const rows = await db
    .select()
    .from(schema.decisionAssessments)
    .where(where)
    .orderBy(desc(schema.decisionAssessments.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map(toDecisionAssessment),
    pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) }
  };
}

/** Returns null (not an empty array) when the decision itself doesn't exist or belongs to another tenant. */
export async function getDecisionOptionsList(db: NexusDb, tenant: TenantContext, decisionId: string): Promise<DecisionOption[] | null> {
  const [decision] = await db
    .select({ id: schema.decisionAssessments.id })
    .from(schema.decisionAssessments)
    .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));
  if (!decision) return null;

  const rows = await db.select().from(schema.decisionOptions).where(eq(schema.decisionOptions.decisionId, decisionId)).orderBy(schema.decisionOptions.rank);
  return rows.map(toDecisionOptionFromRow);
}

export async function getDecisionHistoryList(db: NexusDb, tenant: TenantContext, decisionId: string): Promise<DecisionHistoryEntry[] | null> {
  const [decision] = await db
    .select({ id: schema.decisionAssessments.id })
    .from(schema.decisionAssessments)
    .where(and(eq(schema.decisionAssessments.id, decisionId), eq(schema.decisionAssessments.tenantId, tenant.tenantId)));
  if (!decision) return null;

  const rows = await db
    .select()
    .from(schema.decisionHistory)
    .where(eq(schema.decisionHistory.decisionId, decisionId))
    .orderBy(schema.decisionHistory.createdAt);
  return rows.map(toDecisionHistoryEntry);
}

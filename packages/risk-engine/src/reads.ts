import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext, PaginatedResult, PaginationParams } from "@denarixx/shared-types";
import type { RiskAssessment, RiskEvidenceItem, RiskHistoryEntry, RiskLevel, RiskStatus } from "@denarixx/risk-models";
import { toRiskAssessment, toRiskEvidenceItem, toRiskHistoryEntry } from "./mappers.js";
import { resolvePublicEventIds } from "./internalIds.js";

async function hydrate(db: NexusDb, row: typeof schema.riskAssessments.$inferSelect): Promise<RiskAssessment> {
  const [evidenceRows, publicEventIds] = await Promise.all([
    db.select().from(schema.riskEvidence).where(eq(schema.riskEvidence.riskId, row.id)),
    resolvePublicEventIds(db, row.contributingEventIds)
  ]);
  return toRiskAssessment(row, publicEventIds, evidenceRows.map(toRiskEvidenceItem));
}

export async function getRiskAssessment(db: NexusDb, tenant: TenantContext, riskId: string): Promise<RiskAssessment | null> {
  const [row] = await db
    .select()
    .from(schema.riskAssessments)
    .where(and(eq(schema.riskAssessments.id, riskId), eq(schema.riskAssessments.tenantId, tenant.tenantId)));
  if (!row) return null;
  return hydrate(db, row);
}

export interface ListRiskAssessmentsParams extends PaginationParams {
  riskLevel?: RiskLevel;
  riskType?: string;
  status?: RiskStatus;
  systemId?: string;
  entityId?: string;
}

export async function listRiskAssessments(
  db: NexusDb,
  tenant: TenantContext,
  params: ListRiskAssessmentsParams
): Promise<PaginatedResult<RiskAssessment>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));

  const conditions = [eq(schema.riskAssessments.tenantId, tenant.tenantId)];
  if (params.riskLevel) conditions.push(eq(schema.riskAssessments.riskLevel, params.riskLevel));
  if (params.riskType) conditions.push(eq(schema.riskAssessments.riskType, params.riskType));
  if (params.status) conditions.push(eq(schema.riskAssessments.status, params.status));
  if (params.systemId) conditions.push(eq(schema.riskAssessments.systemId, params.systemId));
  if (params.entityId) conditions.push(eq(schema.riskAssessments.entityId, params.entityId));
  const where = and(...conditions);

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.riskAssessments).where(where);
  const totalItems = countRows[0]?.count ?? 0;

  const rows = await db
    .select()
    .from(schema.riskAssessments)
    .where(where)
    .orderBy(desc(schema.riskAssessments.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const items = await Promise.all(rows.map((row) => hydrate(db, row)));

  return {
    items,
    pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) }
  };
}

/** Returns null (not an empty array) when the risk itself doesn't exist or belongs to another tenant, so callers can tell "no evidence" apart from "no such risk". */
export async function getRiskEvidenceList(db: NexusDb, tenant: TenantContext, riskId: string): Promise<RiskEvidenceItem[] | null> {
  const [risk] = await db
    .select({ id: schema.riskAssessments.id })
    .from(schema.riskAssessments)
    .where(and(eq(schema.riskAssessments.id, riskId), eq(schema.riskAssessments.tenantId, tenant.tenantId)));
  if (!risk) return null;

  const rows = await db.select().from(schema.riskEvidence).where(eq(schema.riskEvidence.riskId, riskId)).orderBy(schema.riskEvidence.createdAt);
  return rows.map(toRiskEvidenceItem);
}

export async function getRiskHistoryList(db: NexusDb, tenant: TenantContext, riskId: string): Promise<RiskHistoryEntry[] | null> {
  const [risk] = await db
    .select({ id: schema.riskAssessments.id })
    .from(schema.riskAssessments)
    .where(and(eq(schema.riskAssessments.id, riskId), eq(schema.riskAssessments.tenantId, tenant.tenantId)));
  if (!risk) return null;

  const rows = await db.select().from(schema.riskHistory).where(eq(schema.riskHistory.riskId, riskId)).orderBy(schema.riskHistory.createdAt);
  return rows.map(toRiskHistoryEntry);
}

import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext, PaginatedResult, PaginationParams } from "@denarixx/shared-types";
import type { TrustAssessment, TrustSubjectType, TrustFactor, TrustConflict } from "@denarixx/trust-models";
import { toTrustAssessment, toTrustFactorRow, toTrustConflictRow } from "./mappers.js";

export async function getTrustAssessment(db: NexusDb, tenant: TenantContext, trustId: string): Promise<TrustAssessment | null> {
  const [row] = await db
    .select()
    .from(schema.trustAssessments)
    .where(and(eq(schema.trustAssessments.id, trustId), eq(schema.trustAssessments.tenantId, tenant.tenantId)));
  if (!row) return null;
  return toTrustAssessment(row);
}

/** Looks up the current trust assessment for a subject directly, without needing to already know the trust assessment's own id - mirrors the one-active-row-per-subject upsert key. */
export async function getTrustAssessmentBySubject(
  db: NexusDb,
  tenant: TenantContext,
  subjectType: TrustSubjectType,
  subjectId: string
): Promise<TrustAssessment | null> {
  const [row] = await db
    .select()
    .from(schema.trustAssessments)
    .where(
      and(
        eq(schema.trustAssessments.tenantId, tenant.tenantId),
        eq(schema.trustAssessments.subjectType, subjectType),
        eq(schema.trustAssessments.subjectId, subjectId)
      )
    );
  if (!row) return null;
  return toTrustAssessment(row);
}

export interface ListTrustAssessmentsParams extends PaginationParams {
  subjectType?: TrustSubjectType;
  systemId?: string;
  entityId?: string;
}

export async function listTrustAssessments(
  db: NexusDb,
  tenant: TenantContext,
  params: ListTrustAssessmentsParams
): Promise<PaginatedResult<TrustAssessment>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));

  const conditions = [eq(schema.trustAssessments.tenantId, tenant.tenantId)];
  if (params.subjectType) conditions.push(eq(schema.trustAssessments.subjectType, params.subjectType));
  if (params.systemId) conditions.push(eq(schema.trustAssessments.systemId, params.systemId));
  if (params.entityId) conditions.push(eq(schema.trustAssessments.entityId, params.entityId));
  const where = and(...conditions);

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.trustAssessments).where(where);
  const totalItems = countRows[0]?.count ?? 0;

  const rows = await db
    .select()
    .from(schema.trustAssessments)
    .where(where)
    .orderBy(desc(schema.trustAssessments.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map(toTrustAssessment),
    pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) }
  };
}

async function trustAssessmentExists(db: NexusDb, tenant: TenantContext, trustId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.trustAssessments.id })
    .from(schema.trustAssessments)
    .where(and(eq(schema.trustAssessments.id, trustId), eq(schema.trustAssessments.tenantId, tenant.tenantId)));
  return Boolean(row);
}

/** Returns null (not an empty array) when the trust assessment itself doesn't exist or belongs to another tenant. */
export async function getTrustFactorsList(db: NexusDb, tenant: TenantContext, trustId: string): Promise<TrustFactor[] | null> {
  if (!(await trustAssessmentExists(db, tenant, trustId))) return null;
  const rows = await db.select().from(schema.trustFactors).where(eq(schema.trustFactors.trustAssessmentId, trustId));
  return rows.map(toTrustFactorRow);
}

/** Returns null (not an empty array) when the trust assessment itself doesn't exist or belongs to another tenant. */
export async function getTrustConflictsList(db: NexusDb, tenant: TenantContext, trustId: string): Promise<TrustConflict[] | null> {
  if (!(await trustAssessmentExists(db, tenant, trustId))) return null;
  const rows = await db.select().from(schema.trustConflicts).where(eq(schema.trustConflicts.trustAssessmentId, trustId));
  return rows.map(toTrustConflictRow);
}

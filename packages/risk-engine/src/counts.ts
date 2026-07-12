import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";

function entityCondition(entityId: string | null) {
  return entityId === null ? isNull(schema.riskAssessments.entityId) : eq(schema.riskAssessments.entityId, entityId);
}

/** Finds the current ACTIVE assessment (if any) for this exact (systemId, entityId, riskType) triple - the target of an upsert. */
export async function findActiveAssessment(
  db: NexusDb,
  tenant: TenantContext,
  systemId: string,
  entityId: string | null,
  riskType: string
) {
  const [row] = await db
    .select()
    .from(schema.riskAssessments)
    .where(
      and(
        eq(schema.riskAssessments.tenantId, tenant.tenantId),
        eq(schema.riskAssessments.systemId, systemId),
        entityCondition(entityId),
        eq(schema.riskAssessments.riskType, riskType),
        eq(schema.riskAssessments.status, "active")
      )
    );
  return row ?? null;
}

/** How many risk_assessments rows (any status) already exist for this exact pattern, ever - the "historical occurrence" scoring factor. */
export async function countHistoricalOccurrences(
  db: NexusDb,
  tenant: TenantContext,
  systemId: string,
  entityId: string | null,
  riskType: string
): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.riskAssessments)
    .where(
      and(
        eq(schema.riskAssessments.tenantId, tenant.tenantId),
        eq(schema.riskAssessments.systemId, systemId),
        entityCondition(entityId),
        eq(schema.riskAssessments.riskType, riskType)
      )
    );
  return rows[0]?.count ?? 0;
}

/** How many times the currently-active assessment (if any) for this pattern has already been re-evaluated - the "recurrence" scoring factor. */
export async function countRecurrences(db: NexusDb, riskId: string | null): Promise<number> {
  if (!riskId) return 0;
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.riskHistory)
    .where(eq(schema.riskHistory.riskId, riskId));
  return rows[0]?.count ?? 0;
}

/** How many OTHER active assessments currently overlap this system - the "active incident overlap" scoring factor. */
export async function countActiveOverlap(db: NexusDb, tenant: TenantContext, systemId: string, excludeRiskId: string | null): Promise<number> {
  const conditions = [
    eq(schema.riskAssessments.tenantId, tenant.tenantId),
    eq(schema.riskAssessments.systemId, systemId),
    eq(schema.riskAssessments.status, "active")
  ];
  if (excludeRiskId) conditions.push(ne(schema.riskAssessments.id, excludeRiskId));
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.riskAssessments)
    .where(and(...conditions));
  return rows[0]?.count ?? 0;
}

import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext, PaginatedResult, PaginationParams } from "@denarixx/shared-types";
import type { ExplainabilityReport, ExplanationSubjectType, ReasoningStep, RuleMatch, PolicyMatch } from "@denarixx/explanation-models";
import { toExplainabilityReport, toRuleMatchRow, toPolicyMatchRow } from "./mappers.js";

export async function getExplanation(db: NexusDb, tenant: TenantContext, explanationId: string): Promise<ExplainabilityReport | null> {
  const [row] = await db
    .select()
    .from(schema.explanations)
    .where(and(eq(schema.explanations.id, explanationId), eq(schema.explanations.tenantId, tenant.tenantId)));
  if (!row) return null;
  return toExplainabilityReport(row);
}

/** Looks up the current explanation for a subject directly, without needing to already know the explanation's own id - mirrors the one-active-row-per-subject upsert key. */
export async function getExplanationBySubject(
  db: NexusDb,
  tenant: TenantContext,
  subjectType: ExplanationSubjectType,
  subjectId: string
): Promise<ExplainabilityReport | null> {
  const [row] = await db
    .select()
    .from(schema.explanations)
    .where(
      and(
        eq(schema.explanations.tenantId, tenant.tenantId),
        eq(schema.explanations.subjectType, subjectType),
        eq(schema.explanations.subjectId, subjectId)
      )
    );
  if (!row) return null;
  return toExplainabilityReport(row);
}

export interface ListExplanationsParams extends PaginationParams {
  subjectType?: ExplanationSubjectType;
  systemId?: string;
  entityId?: string;
}

export async function listExplanations(
  db: NexusDb,
  tenant: TenantContext,
  params: ListExplanationsParams
): Promise<PaginatedResult<ExplainabilityReport>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(200, Math.max(1, params.pageSize));

  const conditions = [eq(schema.explanations.tenantId, tenant.tenantId)];
  if (params.subjectType) conditions.push(eq(schema.explanations.subjectType, params.subjectType));
  if (params.systemId) conditions.push(eq(schema.explanations.systemId, params.systemId));
  if (params.entityId) conditions.push(eq(schema.explanations.entityId, params.entityId));
  const where = and(...conditions);

  const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(schema.explanations).where(where);
  const totalItems = countRows[0]?.count ?? 0;

  const rows = await db
    .select()
    .from(schema.explanations)
    .where(where)
    .orderBy(desc(schema.explanations.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map(toExplainabilityReport),
    pagination: { page, pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / pageSize)) }
  };
}

async function explanationExists(db: NexusDb, tenant: TenantContext, explanationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.explanations.id })
    .from(schema.explanations)
    .where(and(eq(schema.explanations.id, explanationId), eq(schema.explanations.tenantId, tenant.tenantId)));
  return Boolean(row);
}

/** Returns null (not an empty array) when the explanation itself doesn't exist or belongs to another tenant. Reconstructs each step's evidenceIds by joining evidence_links on reasoning_step_id. */
export async function getReasoningStepsList(db: NexusDb, tenant: TenantContext, explanationId: string): Promise<ReasoningStep[] | null> {
  if (!(await explanationExists(db, tenant, explanationId))) return null;

  const stepRows = await db
    .select()
    .from(schema.reasoningSteps)
    .where(eq(schema.reasoningSteps.explanationId, explanationId))
    .orderBy(schema.reasoningSteps.stepOrder);

  const linkRows = await db.select().from(schema.evidenceLinks).where(eq(schema.evidenceLinks.explanationId, explanationId));
  const linksByStep = new Map<string, string[]>();
  for (const link of linkRows) {
    if (!link.reasoningStepId) continue;
    const ids = linksByStep.get(link.reasoningStepId) ?? [];
    ids.push(`${link.sourceType}:${link.sourceId}`);
    linksByStep.set(link.reasoningStepId, ids);
  }

  return stepRows.map((row) => ({
    stepIndex: row.stepOrder,
    traceType: row.traceType,
    description: row.description,
    sourceId: row.sourceId,
    evidenceIds: linksByStep.get(row.id) ?? [],
    occurredAt: row.occurredAt ? row.occurredAt.toISOString() : null,
    detail: row.detail as Record<string, unknown>
  }));
}

/** Returns null (not an empty array) when the explanation itself doesn't exist or belongs to another tenant. */
export async function getEvidenceLinksList(db: NexusDb, tenant: TenantContext, explanationId: string) {
  if (!(await explanationExists(db, tenant, explanationId))) return null;
  const rows = await db.select().from(schema.evidenceLinks).where(eq(schema.evidenceLinks.explanationId, explanationId));
  return rows.map((row) => ({
    id: `${row.sourceType}:${row.sourceId}`,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    description: row.description,
    value: row.value ?? null,
    capturedAt: row.capturedAt.toISOString()
  }));
}

/** Returns null (not an empty array) when the explanation itself doesn't exist or belongs to another tenant. */
export async function getRuleMatchesList(db: NexusDb, tenant: TenantContext, explanationId: string): Promise<RuleMatch[] | null> {
  if (!(await explanationExists(db, tenant, explanationId))) return null;
  const rows = await db.select().from(schema.ruleMatches).where(eq(schema.ruleMatches.explanationId, explanationId));
  return rows.map(toRuleMatchRow);
}

/** Returns null (not an empty array) when the explanation itself doesn't exist or belongs to another tenant. */
export async function getPolicyMatchesList(db: NexusDb, tenant: TenantContext, explanationId: string): Promise<PolicyMatch[] | null> {
  if (!(await explanationExists(db, tenant, explanationId))) return null;
  const rows = await db.select().from(schema.policyMatches).where(eq(schema.policyMatches.explanationId, explanationId));
  return rows.map(toPolicyMatchRow);
}

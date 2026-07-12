import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskRuleDefinition, RiskRuleInput } from "@denarixx/risk-models";
import { toRiskRuleDefinition } from "./mappers.js";

/** All enabled rules for a tenant - risk-rules' evaluateRules filters enabled itself too, but not fetching disabled rows at all keeps this query cheap. */
export async function listEnabledRules(db: NexusDb, tenant: TenantContext): Promise<RiskRuleDefinition[]> {
  const rows = await db
    .select()
    .from(schema.riskRules)
    .where(and(eq(schema.riskRules.tenantId, tenant.tenantId), eq(schema.riskRules.enabled, true)));
  return rows.map(toRiskRuleDefinition);
}

export async function listAllRules(db: NexusDb, tenant: TenantContext): Promise<RiskRuleDefinition[]> {
  const rows = await db.select().from(schema.riskRules).where(eq(schema.riskRules.tenantId, tenant.tenantId));
  return rows.map(toRiskRuleDefinition);
}

/** Inserts one rule for a tenant - the server assigns id/timestamps, never the caller. */
export async function createRule(db: NexusDb, tenant: TenantContext, input: RiskRuleInput): Promise<RiskRuleDefinition> {
  const [row] = await db
    .insert(schema.riskRules)
    .values({
      tenantId: tenant.tenantId,
      name: input.name,
      description: input.description,
      category: input.category,
      riskType: input.riskType,
      baseRiskLevel: input.baseRiskLevel,
      enabled: input.enabled,
      windowMinutes: input.windowMinutes,
      conditions: input.conditions,
      weightOverrides: input.weightOverrides ?? null
    })
    .returning();
  return toRiskRuleDefinition(row!);
}

/**
 * Seeds the illustrative default rules (@denarixx/risk-rules'
 * DEFAULT_RISK_RULES) for a tenant that has none yet - never runs
 * automatically; an operator or seed script opts in explicitly.
 */
export async function seedDefaultRulesForTenant(db: NexusDb, tenant: TenantContext, defaults: RiskRuleInput[]): Promise<RiskRuleDefinition[]> {
  const existing = await listAllRules(db, tenant);
  if (existing.length > 0) return existing;
  const created: RiskRuleDefinition[] = [];
  for (const input of defaults) {
    created.push(await createRule(db, tenant, input));
  }
  return created;
}

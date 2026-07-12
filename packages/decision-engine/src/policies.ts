import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionPolicyDefinition, DecisionPolicyInput } from "@denarixx/decision-models";
import { toDecisionPolicyDefinition } from "./mappers.js";

/** All enabled policies for a tenant, ordered by priority ascending (lower evaluates first - see DecisionPolicyDefinition's doc comment). */
export async function listEnabledPolicies(db: NexusDb, tenant: TenantContext): Promise<DecisionPolicyDefinition[]> {
  const rows = await db
    .select()
    .from(schema.decisionPolicies)
    .where(and(eq(schema.decisionPolicies.tenantId, tenant.tenantId), eq(schema.decisionPolicies.enabled, true)))
    .orderBy(schema.decisionPolicies.priority);
  return rows.map(toDecisionPolicyDefinition);
}

export async function listAllPolicies(db: NexusDb, tenant: TenantContext): Promise<DecisionPolicyDefinition[]> {
  const rows = await db
    .select()
    .from(schema.decisionPolicies)
    .where(eq(schema.decisionPolicies.tenantId, tenant.tenantId))
    .orderBy(schema.decisionPolicies.priority);
  return rows.map(toDecisionPolicyDefinition);
}

/** Inserts one policy for a tenant - the server assigns id/timestamps, never the caller. */
export async function createPolicy(db: NexusDb, tenant: TenantContext, input: DecisionPolicyInput): Promise<DecisionPolicyDefinition> {
  const [row] = await db
    .insert(schema.decisionPolicies)
    .values({
      tenantId: tenant.tenantId,
      name: input.name,
      description: input.description,
      policyType: input.policyType,
      conditions: input.conditions,
      effect: input.effect,
      effectParams: input.effectParams ?? null,
      enabled: input.enabled,
      priority: input.priority
    })
    .returning();
  return toDecisionPolicyDefinition(row!);
}

/** Seeds the illustrative default policies (@denarixx/decision-policies' DEFAULT_DECISION_POLICIES) for a tenant that has none yet - never runs automatically. */
export async function seedDefaultPoliciesForTenant(
  db: NexusDb,
  tenant: TenantContext,
  defaults: DecisionPolicyInput[]
): Promise<DecisionPolicyDefinition[]> {
  const existing = await listAllPolicies(db, tenant);
  if (existing.length > 0) return existing;
  const created: DecisionPolicyDefinition[] = [];
  for (const input of defaults) {
    created.push(await createPolicy(db, tenant, input));
  }
  return created;
}

import { pgTable, uuid, text, timestamp, integer, boolean, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { decisionPolicyEffectEnum } from "./enums.js";

/**
 * A configurable decision policy - `conditions` is a stored
 * PolicyConditionNode tree (@denarixx/decision-models) interpreted
 * generically by @denarixx/decision-policies's evaluator. Covers every
 * policy category the spec lists (tenant-specific, system-specific,
 * time-based, maintenance windows, regulatory constraints, approval
 * requirements, custom business logic) through the same generic
 * mechanism, mirroring risk_rules' "no hardcoded business logic inside
 * routes" convention.
 */
export const decisionPolicies = pgTable(
  "decision_policies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    policyType: text("policy_type").notNull(),
    conditions: jsonb("conditions").notNull(),
    effect: decisionPolicyEffectEnum("effect").notNull(),
    effectParams: jsonb("effect_params"),
    enabled: boolean("enabled").notNull().default(true),
    priority: integer("priority").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_policies_tenant_id_idx").on(table.tenantId),
    index("decision_policies_policy_type_idx").on(table.policyType),
    index("decision_policies_enabled_idx").on(table.enabled),
    index("decision_policies_priority_idx").on(table.priority)
  ]
);

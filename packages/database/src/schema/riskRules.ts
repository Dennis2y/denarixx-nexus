import { pgTable, uuid, text, timestamp, integer, boolean, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { riskLevelEnum } from "./enums.js";

/**
 * A configurable risk rule - `conditions` is a stored ConditionNode tree
 * (@denarixx/risk-models) interpreted generically by
 * @denarixx/risk-rules's evaluator. No rule's specific thresholds or
 * fact paths live in any TypeScript code path - only this generic
 * interpreter does, satisfying "rules must be configurable" / "no
 * hardcoded business logic inside routes".
 */
export const riskRules = pgTable(
  "risk_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    riskType: text("risk_type").notNull(),
    baseRiskLevel: riskLevelEnum("base_risk_level").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    windowMinutes: integer("window_minutes").notNull().default(10),
    conditions: jsonb("conditions").notNull(),
    weightOverrides: jsonb("weight_overrides"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_rules_tenant_id_idx").on(table.tenantId),
    index("risk_rules_risk_type_idx").on(table.riskType),
    index("risk_rules_enabled_idx").on(table.enabled)
  ]
);

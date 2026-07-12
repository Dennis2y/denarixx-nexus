import { pgTable, uuid, text, timestamp, boolean, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { riskRules } from "./riskRules.js";

/**
 * One risk rule's deterministic evaluation record for an explanation, as
 * a real row - backs GET /api/v1/explain/:id/rules. `ruleId` is a
 * nullable FK (set null, not cascaded, on the rule's own deletion) with
 * name/riskType/category snapshotted alongside it so the record stays
 * meaningful even after the live rule is edited or removed - the same
 * survives-later-edits reasoning @denarixx/explanation-models'
 * ruleMatchSchema doc comment gives. Sourced from
 * @denarixx/risk-engine's already-computed condition trace; never
 * re-evaluated here.
 */
export const ruleMatches = pgTable(
  "rule_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ruleId: uuid("rule_id").references(() => riskRules.id, { onDelete: "set null" }),
    ruleName: text("rule_name").notNull(),
    riskType: text("risk_type").notNull(),
    category: text("category").notNull(),
    matched: boolean("matched").notNull(),
    conditionSummary: text("condition_summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("rule_matches_explanation_id_idx").on(table.explanationId),
    index("rule_matches_tenant_id_idx").on(table.tenantId),
    index("rule_matches_rule_id_idx").on(table.ruleId)
  ]
);

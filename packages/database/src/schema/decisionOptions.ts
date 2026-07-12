import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, integer, real, boolean, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { decisionAssessments } from "./decisionAssessments.js";

/**
 * The full candidate set considered for one decision assessment, as real
 * rows (never fewer than 2 - the spec requires the option generator to
 * "never generate only one option"). Backs GET
 * /api/v1/decision/:decisionId/options and re-ranking audits. The
 * `recommendedAction`/`alternativeActions` jsonb fields on
 * decision_assessments are a denormalized copy of this same data for
 * fast single-row reads - this table is the source of truth.
 */
export const decisionOptions = pgTable(
  "decision_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    decisionId: uuid("decision_id")
      .notNull()
      .references(() => decisionAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    decisionType: text("decision_type").notNull(),
    description: text("description").notNull(),
    pros: text("pros")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    cons: text("cons")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    estimatedImpact: text("estimated_impact").notNull(),
    estimatedCost: real("estimated_cost").notNull(),
    estimatedBenefit: real("estimated_benefit").notNull(),
    estimatedRiskReduction: real("estimated_risk_reduction").notNull(),
    policyCompliant: boolean("policy_compliant").notNull(),
    requiredApprovals: jsonb("required_approvals").notNull(),
    rankScore: integer("rank_score").notNull(),
    rank: integer("rank").notNull(),
    isRecommended: boolean("is_recommended").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_options_decision_id_idx").on(table.decisionId),
    index("decision_options_tenant_id_idx").on(table.tenantId),
    index("decision_options_rank_idx").on(table.rank)
  ]
);

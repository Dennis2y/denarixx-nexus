import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, real, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { decisionAssessments } from "./decisionAssessments.js";
import { riskAssessments } from "./riskAssessments.js";

/**
 * One deterministic "what if we took this action" run, persisted for
 * later inspection - powers POST /api/v1/decision/simulate.
 * `decisionId` is nullable: a simulation can run ad-hoc against a risk
 * assessment before any decision exists yet, or against an
 * already-generated decision to compare its recommended action against
 * an alternative (set null on that decision's deletion rather than
 * cascading, since the simulation record itself remains meaningful on
 * its own).
 */
export const decisionSimulations = pgTable(
  "decision_simulations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    decisionId: uuid("decision_id").references(() => decisionAssessments.id, { onDelete: "set null" }),
    riskAssessmentId: uuid("risk_assessment_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    decisionType: text("decision_type").notNull(),
    expectedOutcome: text("expected_outcome").notNull(),
    estimatedRiskReduction: real("estimated_risk_reduction").notNull(),
    estimatedOperationalImpact: text("estimated_operational_impact").notNull(),
    assumptions: text("assumptions")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_simulations_tenant_id_idx").on(table.tenantId),
    index("decision_simulations_decision_id_idx").on(table.decisionId),
    index("decision_simulations_risk_assessment_id_idx").on(table.riskAssessmentId),
    index("decision_simulations_created_at_idx").on(table.createdAt)
  ]
);

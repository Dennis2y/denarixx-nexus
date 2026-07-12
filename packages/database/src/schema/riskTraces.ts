import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { riskAssessments } from "./riskAssessments.js";

/**
 * A cross-link from an explanation to one step of the underlying
 * @denarixx/risk-engine / @denarixx/risk-explanations reasoning trace it
 * explains - `description`/`stepKind` are copied verbatim from
 * risk_assessments.reasoning_trace at generation time (one of
 * rule_matched, condition_evaluated, scoring_factor, evidence_cited).
 * Mirrors decision_traces' cross-link-not-recompute convention for the
 * risk side of the pipeline.
 */
export const riskTraces = pgTable(
  "risk_traces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    riskAssessmentId: uuid("risk_assessment_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    stepKind: text("step_kind").notNull(),
    description: text("description").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_traces_explanation_id_idx").on(table.explanationId),
    index("risk_traces_tenant_id_idx").on(table.tenantId),
    index("risk_traces_risk_assessment_id_idx").on(table.riskAssessmentId)
  ]
);

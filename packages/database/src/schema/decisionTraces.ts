import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { decisionAssessments } from "./decisionAssessments.js";

/**
 * A cross-link from an explanation to one step of the underlying
 * @denarixx/decision-engine reasoning trace it explains -
 * `description`/`stepKind` are copied verbatim from
 * decision_assessments.reasoning_trace at generation time (one of the
 * six DecisionReasoningStepKind values: risk_assessment_reviewed,
 * policy_evaluated, option_generated, option_ranked, trade_off_analyzed,
 * evidence_cited). This table never recomputes decision reasoning - it
 * only re-cites decision-engine's own already-persisted trace so
 * explainability's evidence stays traceable back to its origin without
 * duplicating decision-engine's logic.
 */
export const decisionTraces = pgTable(
  "decision_traces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    decisionAssessmentId: uuid("decision_assessment_id")
      .notNull()
      .references(() => decisionAssessments.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    stepKind: text("step_kind").notNull(),
    description: text("description").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_traces_explanation_id_idx").on(table.explanationId),
    index("decision_traces_tenant_id_idx").on(table.tenantId),
    index("decision_traces_decision_assessment_id_idx").on(table.decisionAssessmentId)
  ]
);

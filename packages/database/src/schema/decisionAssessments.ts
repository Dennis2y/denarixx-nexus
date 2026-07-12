import { pgTable, uuid, text, timestamp, integer, real, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { riskAssessments } from "./riskAssessments.js";
import { decisionStatusEnum, decisionPriorityEnum } from "./enums.js";

/**
 * One structured, evidence-backed decision assessment - the durable form
 * of the Phase 5 spec's exact output field list. Keyed one-active-row-per
 * (tenantId, riskAssessmentId), same upsert-by-pattern convention
 * risk_assessments uses, but with a stricter safety rule enforced at the
 * application layer (@denarixx/decision-engine): a re-evaluation never
 * silently overwrites a row whose `status` is already "approved" or
 * "executed" - it instead leaves that row alone and, if the newly
 * computed recommendation materially differs, writes a fresh
 * decision_history entry noting the recommendation was superseded. This
 * protects human-approval integrity, which risk assessments (which are
 * never approved by a human) don't need to guard against.
 *
 * `recommendedAction`/`alternativeActions` are a denormalized jsonb copy
 * of the winning/losing candidates for fast single-row reads; the full
 * candidate set with rank scores also exists as real rows in
 * decision_options (see that table's own doc comment), backing the
 * `/options` endpoint and any future re-ranking audit needs.
 */
export const decisionAssessments = pgTable(
  "decision_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    systemId: text("system_id").notNull(),
    entityId: text("entity_id"),
    riskAssessmentId: uuid("risk_assessment_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    decisionType: text("decision_type").notNull(),
    decisionStatus: decisionStatusEnum("decision_status").notNull().default("proposed"),
    decisionScore: integer("decision_score").notNull(),
    confidence: real("confidence").notNull(),
    priority: decisionPriorityEnum("priority").notNull(),
    recommendedAction: jsonb("recommended_action").notNull(),
    alternativeActions: jsonb("alternative_actions").notNull(),
    reasoningTrace: jsonb("reasoning_trace").notNull(),
    supportingEvidence: jsonb("supporting_evidence").notNull(),
    tradeOffAnalysis: jsonb("trade_off_analysis").notNull(),
    estimatedImpact: text("estimated_impact").notNull(),
    estimatedCost: real("estimated_cost").notNull(),
    estimatedBenefit: real("estimated_benefit").notNull(),
    estimatedRiskReduction: real("estimated_risk_reduction").notNull(),
    requiredApprovals: jsonb("required_approvals").notNull(),
    rollbackStrategy: text("rollback_strategy").notNull(),
    executionConstraints: jsonb("execution_constraints").notNull(),
    /** Phase 6: set once @denarixx/explainability-engine has produced/refreshed an explanation for this assessment - the background worker's queue signal, exactly mirroring risk_assessments.decisionEvaluatedAt's role for Phase 5. */
    explainedAt: timestamp("explained_at", { withTimezone: true }),
    /** Phase 7: set once @denarixx/trust-engine has produced/refreshed a trust assessment for this assessment - the background worker's queue signal, exactly mirroring explainedAt's role for Phase 6. */
    trustedAt: timestamp("trusted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("decision_assessments_tenant_risk_assessment_idx").on(table.tenantId, table.riskAssessmentId),
    index("decision_assessments_tenant_id_idx").on(table.tenantId),
    index("decision_assessments_system_id_idx").on(table.systemId),
    index("decision_assessments_entity_id_idx").on(table.entityId),
    index("decision_assessments_decision_type_idx").on(table.decisionType),
    index("decision_assessments_decision_status_idx").on(table.decisionStatus),
    index("decision_assessments_priority_idx").on(table.priority),
    index("decision_assessments_created_at_idx").on(table.createdAt),
    index("decision_assessments_risk_assessment_id_idx").on(table.riskAssessmentId),
    index("decision_assessments_explained_at_idx").on(table.explainedAt),
    index("decision_assessments_trusted_at_idx").on(table.trustedAt)
  ]
);

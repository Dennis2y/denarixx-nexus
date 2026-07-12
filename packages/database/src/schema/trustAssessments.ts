import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, integer, real, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { riskAssessments } from "./riskAssessments.js";
import { decisionAssessments } from "./decisionAssessments.js";
import { trustSubjectTypeEnum, trustLevelEnum } from "./enums.js";

/**
 * One structured, deterministic trust assessment - the durable form of
 * the Phase 7 spec's stage-7 output (evidence quantity, source
 * reliability, agreement, freshness, conflicts/gaps), following the same
 * one-active-row-per-(tenantId, subjectType, subjectId) shape
 * `explanations` established in Phase 6. `factors`/`conflicts` also exist
 * as real child rows (`trust_factors`/`trust_conflicts`) for per-item
 * queries; this row is the fast single-read summary.
 */
export const trustAssessments = pgTable(
  "trust_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    subjectType: trustSubjectTypeEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    riskAssessmentId: uuid("risk_assessment_id").references(() => riskAssessments.id, { onDelete: "cascade" }),
    decisionAssessmentId: uuid("decision_assessment_id").references(() => decisionAssessments.id, {
      onDelete: "cascade"
    }),
    systemId: text("system_id").notNull(),
    entityId: text("entity_id"),
    trustScore: real("trust_score").notNull(),
    trustLevel: trustLevelEnum("trust_level").notNull(),
    factors: jsonb("factors").notNull(),
    conflicts: jsonb("conflicts").notNull(),
    evidenceQuantity: integer("evidence_quantity").notNull(),
    evidenceQualityScore: real("evidence_quality_score").notNull(),
    sourceReliabilityScore: real("source_reliability_score").notNull(),
    agreementScore: real("agreement_score").notNull(),
    freshnessScore: real("freshness_score").notNull(),
    conflictPenalty: real("conflict_penalty").notNull(),
    summary: text("summary").notNull(),
    limitations: text("limitations")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    generatorVersion: text("generator_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("trust_assessments_tenant_subject_idx").on(table.tenantId, table.subjectType, table.subjectId),
    index("trust_assessments_tenant_id_idx").on(table.tenantId),
    index("trust_assessments_system_id_idx").on(table.systemId),
    index("trust_assessments_entity_id_idx").on(table.entityId),
    index("trust_assessments_subject_type_idx").on(table.subjectType),
    index("trust_assessments_trust_level_idx").on(table.trustLevel),
    index("trust_assessments_risk_assessment_id_idx").on(table.riskAssessmentId),
    index("trust_assessments_decision_assessment_id_idx").on(table.decisionAssessmentId),
    index("trust_assessments_created_at_idx").on(table.createdAt)
  ]
);

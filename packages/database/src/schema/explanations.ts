import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, real, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { riskAssessments } from "./riskAssessments.js";
import { decisionAssessments } from "./decisionAssessments.js";
import { explanationSubjectTypeEnum } from "./enums.js";

/**
 * One structured, evidence-backed ExplainabilityReport - the durable
 * form of the Phase 6 spec's exact output field list. Keyed
 * one-active-row-per (tenantId, subjectType, subjectId), the same
 * upsert-by-pattern convention risk_assessments/decision_assessments
 * use. `subjectId` duplicates whichever of riskAssessmentId/
 * decisionAssessmentId is populated (exactly one of the two, matching
 * subjectType) as a plain, always-non-null column so a single unique
 * index can enforce the one-report-per-subject invariant without
 * relying on a Postgres partial index (no precedent for those
 * elsewhere in this schema); the two nullable FK columns exist
 * separately to get real referential integrity/cascade-delete from
 * whichever assessment table actually owns the subject.
 *
 * Narratives/reasoningChain/evidenceLinks/ruleMatches/policyMatches/
 * visualGraphs are denormalized jsonb copies of what
 * reasoning_steps/evidence_links/rule_matches/policy_matches store as
 * real rows (see those tables' own doc comments) - this table is the
 * fast single-row read; the child tables are the source of truth for
 * per-step/per-citation querying and audit.
 */
export const explanations = pgTable(
  "explanations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    subjectType: explanationSubjectTypeEnum("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    riskAssessmentId: uuid("risk_assessment_id").references(() => riskAssessments.id, { onDelete: "cascade" }),
    decisionAssessmentId: uuid("decision_assessment_id").references(() => decisionAssessments.id, {
      onDelete: "cascade"
    }),
    systemId: text("system_id").notNull(),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    narrativeExecutive: text("narrative_executive").notNull(),
    narrativeTechnical: text("narrative_technical").notNull(),
    narrativeOperator: text("narrative_operator").notNull(),
    narrativeAuditor: text("narrative_auditor").notNull(),
    narrativeDeveloperSummary: text("narrative_developer_summary").notNull(),
    reasoningChain: jsonb("reasoning_chain").notNull(),
    evidenceLinks: jsonb("evidence_links").notNull(),
    ruleMatches: jsonb("rule_matches").notNull(),
    policyMatches: jsonb("policy_matches").notNull(),
    visualGraphs: jsonb("visual_graphs").notNull(),
    confidence: real("confidence").notNull(),
    evidenceCompleteness: real("evidence_completeness").notNull(),
    contributingFactors: text("contributing_factors")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    limitations: text("limitations")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    generatorVersion: text("generator_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("explanations_tenant_subject_idx").on(table.tenantId, table.subjectType, table.subjectId),
    index("explanations_tenant_id_idx").on(table.tenantId),
    index("explanations_system_id_idx").on(table.systemId),
    index("explanations_entity_id_idx").on(table.entityId),
    index("explanations_subject_type_idx").on(table.subjectType),
    index("explanations_risk_assessment_id_idx").on(table.riskAssessmentId),
    index("explanations_decision_assessment_id_idx").on(table.decisionAssessmentId),
    index("explanations_created_at_idx").on(table.createdAt)
  ]
);

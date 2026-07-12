import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, integer, real, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { correlationGroups } from "./correlationGroups.js";
import { riskLevelEnum, riskStatusEnum } from "./enums.js";

/**
 * One structured, evidence-backed risk assessment - the durable form of
 * the Phase 4 spec's exact output field list. `contributingEventIds`
 * stores this table's own internal event uuids (for joins/timeline
 * lookups); the public API translates these to producer-supplied
 * eventIds on read, the same pattern @denarixx/incident-intelligence uses
 * for correlation group membership.
 *
 * `riskScore`/`confidence` range checks (0-100, 0-1) are enforced at the
 * application layer (risk-models' Zod schema) rather than as a DB CHECK
 * constraint, consistent with how severity/pagination ranges are handled
 * elsewhere in this schema.
 */
export const riskAssessments = pgTable(
  "risk_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    systemId: text("system_id").notNull(),
    entityId: text("entity_id"),
    riskType: text("risk_type").notNull(),
    category: text("category").notNull(),
    riskLevel: riskLevelEnum("risk_level").notNull(),
    riskScore: integer("risk_score").notNull(),
    confidence: real("confidence").notNull(),
    status: riskStatusEnum("status").notNull().default("active"),
    summary: text("summary").notNull(),
    recommendation: text("recommendation").notNull(),
    contributingEventIds: uuid("contributing_event_ids")
      .array()
      .notNull()
      .default(sql`ARRAY[]::uuid[]`),
    correlationGroupId: uuid("correlation_group_id").references(() => correlationGroups.id, { onDelete: "set null" }),
    reasoningTrace: jsonb("reasoning_trace").notNull(),
    affectedAssets: text("affected_assets")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    affectedSystems: text("affected_systems")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    affectedEntities: text("affected_entities")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    nextEvaluationTime: timestamp("next_evaluation_time", { withTimezone: true }),
    /** Phase 5: set once @denarixx/decision-engine has produced/refreshed a decision for this assessment - the background worker's queue signal, exactly mirroring events.riskEvaluatedAt's role for Phase 4. Cleared implicitly by nothing - re-evaluations that materially change this assessment (score/level) should be re-queued by the caller re-setting it to null; see decision-engine's own persist logic for exactly when that happens. */
    decisionEvaluatedAt: timestamp("decision_evaluated_at", { withTimezone: true }),
    /** Phase 6: set once @denarixx/explainability-engine has produced/refreshed an explanation for this assessment - the background worker's queue signal, exactly mirroring decisionEvaluatedAt's role for Phase 5. */
    explainedAt: timestamp("explained_at", { withTimezone: true }),
    /** Phase 7: set once @denarixx/trust-engine has produced/refreshed a trust assessment for this assessment - the background worker's queue signal, exactly mirroring explainedAt's role for Phase 6. */
    trustedAt: timestamp("trusted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_assessments_tenant_id_idx").on(table.tenantId),
    index("risk_assessments_system_id_idx").on(table.systemId),
    index("risk_assessments_entity_id_idx").on(table.entityId),
    index("risk_assessments_risk_type_idx").on(table.riskType),
    index("risk_assessments_risk_level_idx").on(table.riskLevel),
    index("risk_assessments_status_idx").on(table.status),
    index("risk_assessments_created_at_idx").on(table.createdAt),
    index("risk_assessments_correlation_group_id_idx").on(table.correlationGroupId),
    index("risk_assessments_next_evaluation_time_idx").on(table.nextEvaluationTime),
    index("risk_assessments_decision_evaluated_at_idx").on(table.decisionEvaluatedAt),
    index("risk_assessments_explained_at_idx").on(table.explainedAt),
    index("risk_assessments_trusted_at_idx").on(table.trustedAt)
  ]
);

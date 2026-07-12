import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, boolean, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { decisionPolicies } from "./decisionPolicies.js";
import { decisionPolicyEffectEnum } from "./enums.js";

/**
 * One decision policy's deterministic evaluation record for an
 * explanation, as a real row - backs GET /api/v1/explain/:id/policies.
 * `policyId` is a nullable FK (set null, not cascaded, on the policy's
 * own deletion) with name/effect snapshotted alongside it, mirroring
 * rule_matches' survives-later-edits convention. Sourced from
 * @denarixx/decision-policies' already-computed PolicyEvaluationResult;
 * never re-evaluated here.
 */
export const policyMatches = pgTable(
  "policy_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    policyId: uuid("policy_id").references(() => decisionPolicies.id, { onDelete: "set null" }),
    policyName: text("policy_name").notNull(),
    effect: decisionPolicyEffectEnum("effect").notNull(),
    matched: boolean("matched").notNull(),
    blocked: boolean("blocked").notNull(),
    requiredApprovalRoles: text("required_approval_roles")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("policy_matches_explanation_id_idx").on(table.explanationId),
    index("policy_matches_tenant_id_idx").on(table.tenantId),
    index("policy_matches_policy_id_idx").on(table.policyId)
  ]
);

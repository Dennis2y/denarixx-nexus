import { z } from "zod";
import { riskLevelSchema } from "@denarixx/risk-models";

/**
 * The Decision Policy condition DSL - the same design as
 * @denarixx/risk-models' ConditionNode (stored data, interpreted
 * generically by @denarixx/decision-policies's evaluator, never hardcoded
 * per-policy logic anywhere else). `fact` is a dot path resolved against a
 * PolicyEvaluationContext (see @denarixx/decision-policies):
 * `risk.level`, `risk.score`, `risk.category`, `system.criticality`,
 * `decision.type`, `time.hourUtc`, `time.dayOfWeek`, etc.
 */
export const policyComparisonOperatorSchema = z.enum([">", ">=", "<", "<=", "==", "!="]);
export type PolicyComparisonOperator = z.infer<typeof policyComparisonOperatorSchema>;

export const policyFieldCompareConditionSchema = z.object({
  kind: z.literal("fieldCompare"),
  fact: z.string().min(1),
  op: policyComparisonOperatorSchema,
  value: z.union([z.number(), z.string(), z.boolean()])
});
export type PolicyFieldCompareCondition = z.infer<typeof policyFieldCompareConditionSchema>;

export const policyFieldExistsConditionSchema = z.object({
  kind: z.literal("fieldExists"),
  fact: z.string().min(1),
  exists: z.boolean()
});
export type PolicyFieldExistsCondition = z.infer<typeof policyFieldExistsConditionSchema>;

export const policyRiskLevelAtLeastConditionSchema = z.object({
  kind: z.literal("riskLevelAtLeast"),
  level: riskLevelSchema
});
export type PolicyRiskLevelAtLeastCondition = z.infer<typeof policyRiskLevelAtLeastConditionSchema>;

/** True when the evaluation-time `now` falls inside one of the tenant's configured maintenance windows (see PolicyEvaluationContext.maintenanceWindows) - never an inferred or guessed window. */
export const policyInMaintenanceWindowConditionSchema = z.object({
  kind: z.literal("inMaintenanceWindow"),
  inWindow: z.boolean()
});
export type PolicyInMaintenanceWindowCondition = z.infer<typeof policyInMaintenanceWindowConditionSchema>;

/** UTC hour-of-day range check against evaluation-time `now`, e.g. business-hours-only escalation policies. `startHour`/`endHour` are 0-23; a range that wraps past midnight (startHour > endHour) is supported and means "endHour the next day". */
export const policyTimeOfDayBetweenConditionSchema = z.object({
  kind: z.literal("timeOfDayBetween"),
  startHourUtc: z.number().int().min(0).max(23),
  endHourUtc: z.number().int().min(0).max(23)
});
export type PolicyTimeOfDayBetweenCondition = z.infer<typeof policyTimeOfDayBetweenConditionSchema>;

export const policyDayOfWeekInConditionSchema = z.object({
  kind: z.literal("dayOfWeekIn"),
  /** 0 = Sunday .. 6 = Saturday (JS Date#getUTCDay convention). */
  days: z.array(z.number().int().min(0).max(6)).min(1)
});
export type PolicyDayOfWeekInCondition = z.infer<typeof policyDayOfWeekInConditionSchema>;

export const policyLeafConditionSchema = z.discriminatedUnion("kind", [
  policyFieldCompareConditionSchema,
  policyFieldExistsConditionSchema,
  policyRiskLevelAtLeastConditionSchema,
  policyInMaintenanceWindowConditionSchema,
  policyTimeOfDayBetweenConditionSchema,
  policyDayOfWeekInConditionSchema
]);
export type PolicyLeafCondition = z.infer<typeof policyLeafConditionSchema>;

export type PolicyConditionNode =
  | PolicyLeafCondition
  | { kind: "all"; conditions: PolicyConditionNode[] }
  | { kind: "any"; conditions: PolicyConditionNode[] }
  | { kind: "not"; condition: PolicyConditionNode };

export const policyConditionNodeSchema: z.ZodType<PolicyConditionNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    policyFieldCompareConditionSchema,
    policyFieldExistsConditionSchema,
    policyRiskLevelAtLeastConditionSchema,
    policyInMaintenanceWindowConditionSchema,
    policyTimeOfDayBetweenConditionSchema,
    policyDayOfWeekInConditionSchema,
    z.object({ kind: z.literal("all"), conditions: z.array(policyConditionNodeSchema).min(1) }),
    z.object({ kind: z.literal("any"), conditions: z.array(policyConditionNodeSchema).min(1) }),
    z.object({ kind: z.literal("not"), condition: policyConditionNodeSchema })
  ])
);

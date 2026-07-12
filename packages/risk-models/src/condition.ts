import { z } from "zod";
import { nexusSeveritySchema } from "@denarixx/event-schema";

/**
 * The Risk Rule condition DSL. This is *data*, not code: a rule's
 * `conditions` field is one of these node shapes, stored in the
 * `risk_rules` table and interpreted generically by
 * @denarixx/risk-rules's `evaluateConditionTree`. Nothing about a
 * specific rule (thresholds, fact paths, categories) is hardcoded in any
 * route handler or engine function - only the interpreter for this
 * generic shape is.
 *
 * `fact` is a dot path resolved against a RuleEvaluationContext (see
 * @denarixx/risk-rules): `event.severity`, `event.payload.temperature`,
 * `system.criticality`, etc.
 */
export const comparisonOperatorSchema = z.enum([">", ">=", "<", "<=", "==", "!="]);
export type ComparisonOperator = z.infer<typeof comparisonOperatorSchema>;

export const fieldCompareConditionSchema = z.object({
  kind: z.literal("fieldCompare"),
  fact: z.string().min(1),
  op: comparisonOperatorSchema,
  value: z.union([z.number(), z.string(), z.boolean()])
});
export type FieldCompareCondition = z.infer<typeof fieldCompareConditionSchema>;

export const fieldExistsConditionSchema = z.object({
  kind: z.literal("fieldExists"),
  fact: z.string().min(1),
  exists: z.boolean()
});
export type FieldExistsCondition = z.infer<typeof fieldExistsConditionSchema>;

export const severityAtLeastConditionSchema = z.object({
  kind: z.literal("severityAtLeast"),
  severity: nexusSeveritySchema
});
export type SeverityAtLeastCondition = z.infer<typeof severityAtLeastConditionSchema>;

export const correlationSizeAtLeastConditionSchema = z.object({
  kind: z.literal("correlationSizeAtLeast"),
  count: z.number().int().positive()
});
export type CorrelationSizeAtLeastCondition = z.infer<typeof correlationSizeAtLeastConditionSchema>;

/**
 * "Sensor disagreement": across the events currently in scope (the
 * correlation group / rule window), do the values found at `fact` spread
 * wider than `tolerance`? Deterministic (max - min of numeric values found),
 * never a statistical inference or model.
 */
export const fieldVarianceConditionSchema = z.object({
  kind: z.literal("fieldVariance"),
  fact: z.string().min(1),
  op: z.literal("disagreesAcrossGroup"),
  tolerance: z.number().nonnegative(),
  minSamples: z.number().int().positive().default(2)
});
export type FieldVarianceCondition = z.infer<typeof fieldVarianceConditionSchema>;

export const leafConditionSchema = z.discriminatedUnion("kind", [
  fieldCompareConditionSchema,
  fieldExistsConditionSchema,
  severityAtLeastConditionSchema,
  correlationSizeAtLeastConditionSchema,
  fieldVarianceConditionSchema
]);
export type LeafCondition = z.infer<typeof leafConditionSchema>;

/**
 * Mirrors the *input* shape (pre-default-application) of the leaf
 * conditions, since object literals conforming to this type may be
 * constructed directly (e.g. in tests or default rule data) without going
 * through `conditionNodeSchema.parse()` - `minSamples` is therefore
 * optional here and consumers (risk-rules' evaluator) must apply the same
 * default (2) themselves when reading it.
 */
export type LeafConditionInput =
  | FieldCompareCondition
  | FieldExistsCondition
  | SeverityAtLeastCondition
  | CorrelationSizeAtLeastCondition
  | (Omit<FieldVarianceCondition, "minSamples"> & { minSamples?: number });

export type ConditionNode =
  | LeafConditionInput
  | { kind: "all"; conditions: ConditionNode[] }
  | { kind: "any"; conditions: ConditionNode[] }
  | { kind: "not"; condition: ConditionNode };

export const conditionNodeSchema: z.ZodType<ConditionNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    fieldCompareConditionSchema,
    fieldExistsConditionSchema,
    severityAtLeastConditionSchema,
    correlationSizeAtLeastConditionSchema,
    fieldVarianceConditionSchema,
    z.object({ kind: z.literal("all"), conditions: z.array(conditionNodeSchema).min(1) }),
    z.object({ kind: z.literal("any"), conditions: z.array(conditionNodeSchema).min(1) }),
    z.object({ kind: z.literal("not"), condition: conditionNodeSchema })
  ])
);

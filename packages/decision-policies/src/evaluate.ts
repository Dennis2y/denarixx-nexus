import { RISK_LEVELS } from "@denarixx/risk-models";
import type { PolicyComparisonOperator, PolicyConditionNode, PolicyLeafCondition } from "@denarixx/decision-models";
import type { PolicyEvaluationContext, MaintenanceWindow } from "./context.js";
import { resolvePolicyFact } from "./factResolver.js";

/** Mirrors @denarixx/risk-rules' ConditionTraceNode - same shape, same purpose (a full, non-short-circuited explanation of every branch). */
export interface PolicyConditionTraceNode {
  kind: PolicyConditionNode["kind"];
  matched: boolean;
  description: string;
  factValue?: unknown;
  children?: PolicyConditionTraceNode[];
}

function riskLevelRank(level: string): number {
  return RISK_LEVELS.indexOf(level as (typeof RISK_LEVELS)[number]);
}

function compareNumeric(a: unknown, op: PolicyComparisonOperator, b: number): boolean | null {
  if (typeof a !== "number" || !Number.isFinite(a)) return null;
  switch (op) {
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case "==":
      return a === b;
    case "!=":
      return a !== b;
    default:
      return null;
  }
}

/** Deterministic: an instant is "in a maintenance window" iff it falls within [start, end] (inclusive) of at least one configured window - never inferred or recurring-schedule-derived. */
export function isWithinMaintenanceWindow(now: string, windows: MaintenanceWindow[]): boolean {
  const nowMs = new Date(now).getTime();
  return windows.some((w) => {
    const startMs = new Date(w.start).getTime();
    const endMs = new Date(w.end).getTime();
    return nowMs >= startMs && nowMs <= endMs;
  });
}

function evaluateLeaf(node: PolicyLeafCondition, context: PolicyEvaluationContext): PolicyConditionTraceNode {
  switch (node.kind) {
    case "fieldCompare": {
      const value = resolvePolicyFact(node.fact, context);
      let matched: boolean;
      if (node.op === "==" || node.op === "!=") {
        matched = node.op === "==" ? value === node.value : value !== node.value;
      } else {
        const numericValue = typeof node.value === "number" ? node.value : NaN;
        matched = compareNumeric(value, node.op, numericValue) === true;
      }
      return {
        kind: "fieldCompare",
        matched,
        description: `${node.fact} ${node.op} ${JSON.stringify(node.value)} (actual: ${JSON.stringify(value)})`,
        factValue: value
      };
    }
    case "fieldExists": {
      const value = resolvePolicyFact(node.fact, context);
      const exists = value !== undefined && value !== null;
      return {
        kind: "fieldExists",
        matched: exists === node.exists,
        description: `${node.fact} ${node.exists ? "exists" : "does not exist"} (actual: ${exists ? "exists" : "missing"})`,
        factValue: value
      };
    }
    case "riskLevelAtLeast": {
      const matched = riskLevelRank(context.riskAssessment.riskLevel) >= riskLevelRank(node.level);
      return {
        kind: "riskLevelAtLeast",
        matched,
        description: `risk level (${context.riskAssessment.riskLevel}) at least ${node.level}`,
        factValue: context.riskAssessment.riskLevel
      };
    }
    case "inMaintenanceWindow": {
      const actual = isWithinMaintenanceWindow(context.now, context.maintenanceWindows);
      return {
        kind: "inMaintenanceWindow",
        matched: actual === node.inWindow,
        description: `in a maintenance window: ${actual} (checked ${node.inWindow})`,
        factValue: actual
      };
    }
    case "timeOfDayBetween": {
      const hour = new Date(context.now).getUTCHours();
      const { startHourUtc, endHourUtc } = node;
      const matched = startHourUtc <= endHourUtc ? hour >= startHourUtc && hour < endHourUtc : hour >= startHourUtc || hour < endHourUtc;
      return {
        kind: "timeOfDayBetween",
        matched,
        description: `UTC hour ${hour} within [${startHourUtc}, ${endHourUtc})`,
        factValue: hour
      };
    }
    case "dayOfWeekIn": {
      const day = new Date(context.now).getUTCDay();
      return {
        kind: "dayOfWeekIn",
        matched: node.days.includes(day),
        description: `UTC day-of-week ${day} in [${node.days.join(", ")}]`,
        factValue: day
      };
    }
  }
}

/**
 * Deterministically evaluates a stored PolicyConditionNode tree against a
 * PolicyEvaluationContext. Every branch (matched or not) is recorded in
 * the returned trace, mirroring @denarixx/risk-rules' evaluateConditionTree.
 */
export function evaluatePolicyConditionTree(node: PolicyConditionNode, context: PolicyEvaluationContext): PolicyConditionTraceNode {
  if (node.kind === "all") {
    const children = node.conditions.map((child) => evaluatePolicyConditionTree(child, context));
    return { kind: "all", matched: children.every((c) => c.matched), description: `ALL of ${children.length} condition(s)`, children };
  }
  if (node.kind === "any") {
    const children = node.conditions.map((child) => evaluatePolicyConditionTree(child, context));
    return { kind: "any", matched: children.some((c) => c.matched), description: `ANY of ${children.length} condition(s)`, children };
  }
  if (node.kind === "not") {
    const child = evaluatePolicyConditionTree(node.condition, context);
    return { kind: "not", matched: !child.matched, description: "NOT", children: [child] };
  }
  return evaluateLeaf(node, context);
}

export function flattenPolicyTrace(trace: PolicyConditionTraceNode): PolicyConditionTraceNode[] {
  const out: PolicyConditionTraceNode[] = [trace];
  for (const child of trace.children ?? []) {
    out.push(...flattenPolicyTrace(child));
  }
  return out;
}

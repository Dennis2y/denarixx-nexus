import { NEXUS_SEVERITIES, type NexusSeverity } from "@denarixx/event-schema";
import type { ConditionNode, ComparisonOperator, LeafConditionInput } from "@denarixx/risk-models";
import type { RuleEvaluationContext } from "./context.js";
import { resolveFact, resolveNumericFactAcrossGroup } from "./factResolver.js";

/**
 * One node of the evaluated tree - mirrors the shape of the ConditionNode
 * it was produced from, but with the deterministic result and the actual
 * values used attached, so a full explanation can be built from it
 * without re-running anything (see @denarixx/risk-explanations).
 */
export interface ConditionTraceNode {
  kind: ConditionNode["kind"];
  matched: boolean;
  description: string;
  factValue?: unknown;
  children?: ConditionTraceNode[];
}

function severityRank(severity: NexusSeverity): number {
  return NEXUS_SEVERITIES.indexOf(severity);
}

function compareNumeric(a: unknown, op: ComparisonOperator, b: number): boolean | null {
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

function evaluateLeaf(node: LeafConditionInput, context: RuleEvaluationContext): ConditionTraceNode {
  switch (node.kind) {
    case "fieldCompare": {
      const value = resolveFact(node.fact, context);
      let matched: boolean;
      if (node.op === "==" || node.op === "!=") {
        matched = node.op === "==" ? value === node.value : value !== node.value;
      } else {
        const numericValue = typeof node.value === "number" ? node.value : NaN;
        const result = compareNumeric(value, node.op, numericValue);
        matched = result === true;
      }
      return {
        kind: "fieldCompare",
        matched,
        description: `${node.fact} ${node.op} ${JSON.stringify(node.value)} (actual: ${JSON.stringify(value)})`,
        factValue: value
      };
    }
    case "fieldExists": {
      const value = resolveFact(node.fact, context);
      const exists = value !== undefined && value !== null;
      return {
        kind: "fieldExists",
        matched: exists === node.exists,
        description: `${node.fact} ${node.exists ? "exists" : "does not exist"} (actual: ${exists ? "exists" : "missing"})`,
        factValue: value
      };
    }
    case "severityAtLeast": {
      const matched = severityRank(context.event.severity) >= severityRank(node.severity);
      return {
        kind: "severityAtLeast",
        matched,
        description: `event severity (${context.event.severity}) at least ${node.severity}`,
        factValue: context.event.severity
      };
    }
    case "correlationSizeAtLeast": {
      const size = context.groupEvents.length;
      return {
        kind: "correlationSizeAtLeast",
        matched: size >= node.count,
        description: `group size ${size} >= ${node.count}`,
        factValue: size
      };
    }
    case "fieldVariance": {
      const minSamples = node.minSamples ?? 2;
      const values = resolveNumericFactAcrossGroup(node.fact, context);
      if (values.length < minSamples) {
        return {
          kind: "fieldVariance",
          matched: false,
          description: `insufficient samples for ${node.fact} (found ${values.length}, need ${minSamples})`,
          factValue: values
        };
      }
      const spread = Math.max(...values) - Math.min(...values);
      return {
        kind: "fieldVariance",
        matched: spread > node.tolerance,
        description: `${node.fact} spread across group = ${spread} (tolerance ${node.tolerance}, samples ${JSON.stringify(values)})`,
        factValue: values
      };
    }
  }
}

/**
 * Deterministically evaluates a stored ConditionNode tree against a
 * RuleEvaluationContext. Every branch of the tree, matched or not, is
 * recorded in the returned trace - nothing is short-circuited away from
 * the explanation, even though boolean evaluation itself is standard
 * short-circuit AND/OR/NOT.
 */
export function evaluateConditionTree(node: ConditionNode, context: RuleEvaluationContext): ConditionTraceNode {
  if (node.kind === "all") {
    const children = node.conditions.map((child) => evaluateConditionTree(child, context));
    return {
      kind: "all",
      matched: children.every((child) => child.matched),
      description: `ALL of ${children.length} condition(s)`,
      children
    };
  }
  if (node.kind === "any") {
    const children = node.conditions.map((child) => evaluateConditionTree(child, context));
    return {
      kind: "any",
      matched: children.some((child) => child.matched),
      description: `ANY of ${children.length} condition(s)`,
      children
    };
  }
  if (node.kind === "not") {
    const child = evaluateConditionTree(node.condition, context);
    return { kind: "not", matched: !child.matched, description: "NOT", children: [child] };
  }
  return evaluateLeaf(node, context);
}

/** Flattens a trace tree into a linear list, depth-first - useful for building reasoningTrace steps. */
export function flattenTrace(trace: ConditionTraceNode): ConditionTraceNode[] {
  const out: ConditionTraceNode[] = [trace];
  for (const child of trace.children ?? []) {
    out.push(...flattenTrace(child));
  }
  return out;
}

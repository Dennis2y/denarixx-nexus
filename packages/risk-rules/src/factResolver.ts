import type { StoredEvent } from "@denarixx/operational-memory";
import type { RuleEvaluationContext } from "./context.js";

/**
 * Resolves a dot-path `fact` string (e.g. "event.severity",
 * "event.payload.temperature", "system.criticality") against the
 * evaluation context. Returns `undefined` if any segment along the path
 * is missing - conditions treat that as "did not match" rather than
 * throwing, since a rule referencing a sensor field that a particular
 * event simply doesn't carry is an expected, not exceptional, case.
 */
export function resolveFact(fact: string, context: RuleEvaluationContext): unknown {
  const segments = fact.split(".");
  const [root, ...rest] = segments;

  let current: unknown;
  if (root === "event") {
    current = context.event;
  } else if (root === "system") {
    current = context.system;
  } else {
    return undefined;
  }

  for (const segment of rest) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/**
 * Resolves `fact` against each event in `context.groupEvents`, returning
 * only the numeric values found - used by the `fieldVariance` condition to
 * measure disagreement across a set of events deterministically (max -
 * min), never as a statistical inference.
 */
export function resolveNumericFactAcrossGroup(fact: string, context: RuleEvaluationContext): number[] {
  const values: number[] = [];
  for (const event of context.groupEvents) {
    const perEventContext: RuleEvaluationContext = { ...context, event };
    const value = resolveFact(fact, perEventContext);
    if (typeof value === "number" && Number.isFinite(value)) {
      values.push(value);
    }
  }
  return values;
}

export function eventPayloadPathHint(event: StoredEvent): string[] {
  return Object.keys(event.payload ?? {});
}

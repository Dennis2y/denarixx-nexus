import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskAssessment } from "@denarixx/risk-models";
import { evaluateRules } from "@denarixx/risk-rules";
import { gatherRiskEvaluationContext } from "./context.js";
import { listEnabledRules } from "./rules.js";
import { persistMatchedRule } from "./persist.js";
import { markEventRiskEvaluated } from "./markEvaluated.js";

export interface EvaluateRiskOptions {
  /** Evaluation-time "now", for deterministic scoring and historical replay - defaults to the real current time. */
  now?: string;
}

/**
 * Evaluates every enabled rule for this tenant against one event's full
 * context (correlation group, system criticality) and persists a risk
 * assessment for each rule that matches (a single event can legitimately
 * trigger more than one distinct risk pattern). Returns every assessment
 * touched by this call - newly created or re-affirmed.
 *
 * Marks the event `riskEvaluatedAt` regardless of whether anything
 * matched, so the background worker's "not yet evaluated" queue
 * (events.riskEvaluatedAt IS NULL) always drains.
 */
export async function evaluateRiskForEvent(
  db: NexusDb,
  tenant: TenantContext,
  eventId: string,
  options: EvaluateRiskOptions = {}
): Promise<RiskAssessment[]> {
  const now = options.now ?? new Date().toISOString();

  const context = await gatherRiskEvaluationContext(db, tenant, eventId);
  if (!context) return [];

  const rules = await listEnabledRules(db, tenant);
  const ruleResults = evaluateRules(rules, {
    event: context.event,
    groupEvents: context.groupEvents,
    system: context.system
  });

  const assessments: RiskAssessment[] = [];
  for (const result of ruleResults) {
    if (!result.matched) continue;
    assessments.push(await persistMatchedRule(db, tenant, result, context, now));
  }

  await markEventRiskEvaluated(db, context.event.id, now);

  return assessments;
}

/**
 * Evaluates a batch of events, one at a time and in array order. Multiple
 * events can converge on the same underlying assessment (same
 * systemId/entityId/riskType) - persistMatchedRule's upsert makes that
 * safe and correct regardless of order or repetition.
 */
export async function evaluateRiskBatch(
  db: NexusDb,
  tenant: TenantContext,
  eventIds: string[],
  options: EvaluateRiskOptions = {}
): Promise<RiskAssessment[]> {
  const all: RiskAssessment[] = [];
  for (const eventId of eventIds) {
    all.push(...(await evaluateRiskForEvent(db, tenant, eventId, options)));
  }
  return all;
}

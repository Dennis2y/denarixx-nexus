import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { listEvents } from "@denarixx/operational-memory";
import type { RiskAssessment } from "@denarixx/risk-models";
import { evaluateRiskForEvent, type EvaluateRiskOptions } from "./evaluate.js";

export interface ReplayHistoricalParams {
  systemId?: string;
  occurredFrom?: string;
  occurredTo?: string;
}

export interface ReplayResult {
  evaluatedEventCount: number;
  assessments: RiskAssessment[];
}

const REPLAY_PAGE_SIZE = 200;

/**
 * Safely re-runs risk evaluation over an already-ingested historical
 * range, oldest first - exactly what live processing would have done,
 * since evaluateRiskForEvent is a pure, deterministic function of
 * already-persisted data plus the injected `now`. Safe to run more than
 * once: persistMatchedRule's upsert-by-(systemId, entityId, riskType)
 * logic means re-running over the same range never creates duplicate
 * assessments - it only re-affirms/updates the existing one (recording
 * another risk_history entry each time, which is the expected, visible
 * cost of re-running a replay, not a bug).
 */
export async function replayHistoricalEvaluation(
  db: NexusDb,
  tenant: TenantContext,
  params: ReplayHistoricalParams,
  options: EvaluateRiskOptions = {}
): Promise<ReplayResult> {
  const collected: Awaited<ReturnType<typeof listEvents>>["items"] = [];
  let page = 1;

  // listEvents pages are ordered most-recent-first; gather every page,
  // then reverse the whole collected set into chronological order before
  // replaying (a rule's "frequency"/"correlation size" factors depend on
  // what's already happened *before* the event being scored, so replay
  // order must match real time order).
  for (;;) {
    const result = await listEvents(db, tenant, {
      systemId: params.systemId,
      occurredFrom: params.occurredFrom,
      occurredTo: params.occurredTo,
      page,
      pageSize: REPLAY_PAGE_SIZE
    });
    collected.push(...result.items);
    if (page >= result.pagination.totalPages) break;
    page += 1;
  }

  const chronological = [...collected].reverse();

  let evaluatedEventCount = 0;
  const assessments: RiskAssessment[] = [];
  for (const event of chronological) {
    const results = await evaluateRiskForEvent(db, tenant, event.eventId, options);
    evaluatedEventCount += 1;
    assessments.push(...results);
  }

  return { evaluatedEventCount, assessments };
}

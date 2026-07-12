import { z } from "zod";

/**
 * A decision's lifecycle. `proposed` -> (if any approval is required)
 * `pending_approval` -> `approved` -> `executed`, or `rejected` at the
 * approval step. `superseded` means a later re-evaluation produced a
 * materially different recommendation while this one was still only
 * `proposed`/`pending_approval` (never while `approved`/`executed` -
 * decision-engine never silently overwrites a human-approved or
 * already-executed decision; see @denarixx/decision-engine's upsert
 * logic).
 */
export const DECISION_STATUSES = ["proposed", "pending_approval", "approved", "rejected", "executed", "superseded"] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];
export const decisionStatusSchema = z.enum(DECISION_STATUSES);

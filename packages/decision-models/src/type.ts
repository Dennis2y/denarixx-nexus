import { z } from "zod";

/**
 * The 14 built-in decision (action) types from the Phase 5 spec's
 * "DECISION TYPES" section, in the exact order listed there. This is a
 * *default vocabulary*, not a closed set - `decisionTypeSchema` below is
 * permissive (any non-empty string) so tenants can register their own
 * custom actions ("Tenant Custom Actions" per the spec), exactly the same
 * open/default-plus-custom pattern @denarixx/risk-models uses for
 * RiskCategory.
 */
export const DEFAULT_DECISION_TYPES = [
  "Monitor",
  "Investigate",
  "Escalate",
  "Notify",
  "Restart",
  "Shutdown",
  "Isolate",
  "Quarantine",
  "Replace",
  "Repair",
  "Reconfigure",
  "Ignore",
  "ManualReview",
  "TenantCustom"
] as const;
export type DefaultDecisionType = (typeof DEFAULT_DECISION_TYPES)[number];

/** Permissive: any non-empty string up to 100 chars, so tenant-custom action names validate identically to the 14 built-ins. */
export const decisionTypeSchema = z.string().min(1).max(100);
export type DecisionType = z.infer<typeof decisionTypeSchema>;

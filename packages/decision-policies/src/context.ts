import type { RiskAssessment } from "@denarixx/risk-models";

export interface PolicySystemContext {
  systemId: string;
  criticality: string;
}

/** One tenant-configured maintenance window - both bounds are ISO 8601 instants, not a recurring schedule (a recurring-window generator is future scope; see docs/architecture.md's Phase 5 status). */
export interface MaintenanceWindow {
  start: string;
  end: string;
}

/**
 * Everything a decision policy's condition tree is allowed to see,
 * gathered by @denarixx/decision-engine before evaluation -
 * decision-policies itself never touches a database or does I/O, only
 * interprets already-fetched data (same separation risk-rules keeps from
 * risk-engine).
 */
export interface PolicyEvaluationContext {
  riskAssessment: RiskAssessment;
  /** The candidate action currently being checked against every policy. */
  decisionType: string;
  system: PolicySystemContext | null;
  /** Injected, never read from the real clock inside this package - see "Determinism" in docs/architecture.md. */
  now: string;
  maintenanceWindows: MaintenanceWindow[];
}

import type { ExecutionConstraints } from "@denarixx/decision-models";
import type { DecisionTypeProfile } from "@denarixx/decision-ranking";

/** Fixed, deterministic rollback-strategy template per decisionType - never fabricated per instance. */
const ROLLBACK_STRATEGIES: Record<string, string> = {
  Monitor: "No rollback needed - monitoring has no side effects to undo.",
  Investigate: "No rollback needed - investigation has no side effects to undo.",
  Escalate: "Withdraw the escalation and notify the assigned operator that it is no longer needed.",
  Notify: "No rollback needed - notifications have no side effects to undo.",
  Restart: "If the restart does not resolve the issue, restore the service from its last known-good state and re-open the decision.",
  Shutdown: "Restart the system from its last known-good configuration once the underlying risk is confirmed resolved.",
  Isolate: "Rejoin the isolated system to normal network/traffic flow once cleared.",
  Quarantine: "Release the quarantined resource back into normal operation once cleared.",
  Replace: "Restore or re-provision the original component if the replacement introduces a new fault.",
  Repair: "Revert the repair and re-open the decision if verification fails post-repair.",
  Reconfigure: "Restore the previous configuration snapshot if the new configuration does not resolve the risk.",
  Ignore: "No rollback needed - ignoring has no side effects to undo; simply re-evaluate if the risk escalates.",
  ManualReview: "No rollback needed - manual review has no side effects to undo.",
  TenantCustom: "Follow the tenant-specific rollback procedure defined for this custom action."
};

const DEFAULT_ROLLBACK_STRATEGY =
  "No pre-defined rollback strategy exists for this decision type - use standard incident rollback procedures.";

export function getRollbackStrategy(decisionType: string): string {
  return ROLLBACK_STRATEGIES[decisionType] ?? DEFAULT_ROLLBACK_STRATEGY;
}

/** decisionTypes considered disruptive enough to require a maintenance window by default. */
const REQUIRES_MAINTENANCE_WINDOW: ReadonlySet<string> = new Set(["Shutdown", "Isolate", "Quarantine", "Replace", "Repair"]);

const PREREQUISITE_ACTIONS: Record<string, string[]> = {
  Shutdown: ["Notify affected stakeholders", "Confirm no in-flight transactions on the system"],
  Replace: ["Confirm replacement component/capacity is available"],
  Repair: ["Confirm repair procedure and any required parts are available"]
};

export function buildExecutionConstraints(decisionType: string, profile: DecisionTypeProfile): ExecutionConstraints {
  return {
    requiresMaintenanceWindow: REQUIRES_MAINTENANCE_WINDOW.has(decisionType),
    prerequisiteActions: PREREQUISITE_ACTIONS[decisionType] ?? [],
    estimatedDurationMinutes: profile.estimatedDowntimeMinutes > 0 ? profile.estimatedDowntimeMinutes : null,
    notes: ""
  };
}

import type { DecisionPolicyInput } from "@denarixx/decision-models";

/**
 * Three illustrative default policies, one per major category the Phase 5
 * spec's "DECISION POLICY ENGINE" section lists (approval requirements;
 * maintenance windows; time-based/business-priority rules) - not an
 * exhaustive policy set, a starting point a tenant can edit, disable, or
 * add to. Nothing about these is hardcoded into decision-engine itself;
 * they are ordinary rows a tenant could equally have authored via the
 * policy CRUD surface.
 */
export const DEFAULT_DECISION_POLICIES: DecisionPolicyInput[] = [
  {
    name: "Require operator approval for high-risk disruptive actions",
    description: "Shutdown, Isolate, and Quarantine actions against a HIGH-or-higher risk assessment require an operator to sign off before execution.",
    policyType: "approval",
    conditions: {
      kind: "all",
      conditions: [
        { kind: "riskLevelAtLeast", level: "HIGH" },
        {
          kind: "any",
          conditions: [
            { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Shutdown" },
            { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Isolate" },
            { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Quarantine" }
          ]
        }
      ]
    },
    effect: "require_approval",
    effectParams: { approval: { role: "operator", reason: "Disruptive action against a HIGH-or-higher risk assessment" } },
    enabled: true,
    priority: 0
  },
  {
    name: "Disruptive actions must wait for a maintenance window",
    description: "Restart and Shutdown are blocked outside a configured maintenance window - Monitor/Investigate/Notify/Escalate remain available immediately.",
    policyType: "maintenance_window",
    conditions: {
      kind: "all",
      conditions: [
        {
          kind: "any",
          conditions: [
            { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Restart" },
            { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Shutdown" }
          ]
        },
        { kind: "not", condition: { kind: "inMaintenanceWindow", inWindow: true } }
      ]
    },
    effect: "block",
    effectParams: null,
    enabled: true,
    priority: 10
  },
  {
    name: "Escalate priority for high risk reported outside business hours",
    description: "A HIGH-or-higher risk assessment evaluated outside 09:00-17:00 UTC on a weekday gets its resulting decision's priority bumped up one step - fewer staff are typically on hand to notice it otherwise.",
    policyType: "time_based",
    conditions: {
      kind: "all",
      conditions: [
        { kind: "riskLevelAtLeast", level: "HIGH" },
        {
          kind: "not",
          condition: {
            kind: "all",
            conditions: [
              { kind: "timeOfDayBetween", startHourUtc: 9, endHourUtc: 17 },
              { kind: "dayOfWeekIn", days: [1, 2, 3, 4, 5] }
            ]
          }
        }
      ]
    },
    effect: "adjust_priority",
    effectParams: { priorityDelta: 1 },
    enabled: true,
    priority: 20
  }
];

import type { ApprovalRequirement, DecisionPolicyDefinition } from "@denarixx/decision-models";
import type { PolicyEvaluationContext } from "./context.js";
import { evaluatePolicyConditionTree, type PolicyConditionTraceNode } from "./evaluate.js";

export interface PolicyEvaluationResult {
  policy: DecisionPolicyDefinition;
  matched: boolean;
  trace: PolicyConditionTraceNode;
}

/** The combined effect of every matched, enabled policy against one candidate decision option. */
export interface PolicyEvaluationOutcome {
  blocked: boolean;
  blockedByPolicyIds: string[];
  requiredApprovals: ApprovalRequirement[];
  priorityDelta: number;
  results: PolicyEvaluationResult[];
}

function dedupeApprovals(approvals: ApprovalRequirement[]): ApprovalRequirement[] {
  const seen = new Map<string, ApprovalRequirement>();
  for (const approval of approvals) {
    if (!seen.has(approval.role)) seen.set(approval.role, approval);
  }
  return Array.from(seen.values());
}

/**
 * Evaluates every enabled policy (sorted by `priority` ascending - lower
 * evaluates first) against one candidate decision option and folds their
 * effects into a single outcome. `block` always wins regardless of
 * ordering (an option blocked by one policy stays blocked even if a
 * later, lower-priority policy would have allowed it) - policies compose
 * conservatively, never permissively.
 */
export function evaluatePolicies(policies: DecisionPolicyDefinition[], context: PolicyEvaluationContext): PolicyEvaluationOutcome {
  const enabled = [...policies].filter((p) => p.enabled).sort((a, b) => a.priority - b.priority);

  const results: PolicyEvaluationResult[] = [];
  let blocked = false;
  const blockedByPolicyIds: string[] = [];
  let requiredApprovals: ApprovalRequirement[] = [];
  let priorityDelta = 0;

  for (const policy of enabled) {
    const trace = evaluatePolicyConditionTree(policy.conditions, context);
    const matched = trace.matched;
    results.push({ policy, matched, trace });
    if (!matched) continue;

    switch (policy.effect) {
      case "block":
        blocked = true;
        blockedByPolicyIds.push(policy.id);
        break;
      case "require_approval":
        if (policy.effectParams?.approval) requiredApprovals.push(policy.effectParams.approval);
        break;
      case "adjust_priority":
        priorityDelta += policy.effectParams?.priorityDelta ?? 0;
        break;
      case "allow":
        break;
    }
  }

  requiredApprovals = dedupeApprovals(requiredApprovals);

  return { blocked, blockedByPolicyIds, requiredApprovals, priorityDelta, results };
}

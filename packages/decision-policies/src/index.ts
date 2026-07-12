export type { PolicySystemContext, MaintenanceWindow, PolicyEvaluationContext } from "./context.js";
export { resolvePolicyFact } from "./factResolver.js";
export {
  evaluatePolicyConditionTree,
  flattenPolicyTrace,
  isWithinMaintenanceWindow,
  type PolicyConditionTraceNode
} from "./evaluate.js";
export { evaluatePolicies, type PolicyEvaluationResult, type PolicyEvaluationOutcome } from "./policy.js";
export { DEFAULT_DECISION_POLICIES } from "./defaultPolicies.js";

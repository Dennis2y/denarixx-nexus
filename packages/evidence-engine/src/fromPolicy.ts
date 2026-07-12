import type { DecisionPolicyDefinition } from "@denarixx/decision-models";
import type { EvidenceLink } from "@denarixx/explanation-models";
import { evidenceLinkId } from "./id.js";

/** One citation per decision policy that matched the decision's evaluation context. */
export function buildEvidenceFromPolicies(policies: DecisionPolicyDefinition[], now: string): EvidenceLink[] {
  return policies.map((policy) => ({
    id: evidenceLinkId("decision_policy", policy.id),
    sourceType: "decision_policy" as const,
    sourceId: policy.id,
    description: `Decision policy "${policy.name}" (${policy.effect}): ${policy.description}`,
    value: { effect: policy.effect, policyType: policy.policyType },
    capturedAt: now
  }));
}

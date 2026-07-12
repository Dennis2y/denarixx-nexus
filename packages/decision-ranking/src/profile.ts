/**
 * The deterministic per-decision-type effectiveness/cost table referenced
 * by @denarixx/decision-models' DecisionOption doc comment. This is the
 * *only* place estimatedCost/estimatedBenefit/estimatedRiskReduction/
 * operationalImpact/estimatedDowntimeMinutes/baseConfidence numbers for a
 * built-in decision type come from - a fixed, documented lookup table,
 * never a per-instance ML/LLM estimate ("no fake AI"). Every value is a
 * relative 0-1 (or, for downtime, whole-minute) estimate calibrated
 * against the other rows in this same table, not a claim about any real
 * system's actual dollar cost or clock time.
 *
 * `operationalImpact` is "how disruptive taking this action is" (0 = no
 * disruption, 1 = maximum disruption) - kept separate from
 * `estimatedCost` (effort/resource cost to execute) per the Phase 5
 * spec's ranking factor list, which names them as two distinct factors.
 */
export interface DecisionTypeProfile {
  estimatedCost: number;
  estimatedBenefit: number;
  estimatedRiskReduction: number;
  operationalImpact: number;
  estimatedDowntimeMinutes: number;
  baseConfidence: number;
  pros: string[];
  cons: string[];
}

/**
 * Fallback profile for any decisionType string not present in
 * DECISION_TYPE_PROFILES below - covers tenant-registered custom action
 * names (decisionTypeSchema is intentionally an open string, per
 * @denarixx/decision-models' type.ts) as well as the literal
 * "TenantCustom" built-in placeholder. Deliberately mid-range and
 * lower-confidence: an unrecognized action has no calibrated data behind
 * it yet.
 */
export const DEFAULT_DECISION_TYPE_PROFILE: DecisionTypeProfile = {
  estimatedCost: 0.3,
  estimatedBenefit: 0.5,
  estimatedRiskReduction: 0.4,
  operationalImpact: 0.3,
  estimatedDowntimeMinutes: 15,
  baseConfidence: 0.5,
  pros: ["Tailored to a tenant-specific operational need"],
  cons: ["No calibrated historical effectiveness data yet available for this action type"]
};

/** The 14 built-in decision types from the Phase 5 spec's "DECISION TYPES" list, in the exact order given there. */
export const DECISION_TYPE_PROFILES: Record<string, DecisionTypeProfile> = {
  Monitor: {
    estimatedCost: 0.05,
    estimatedBenefit: 0.2,
    estimatedRiskReduction: 0.1,
    operationalImpact: 0.02,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.9,
    pros: ["No operational disruption", "Fast to initiate"],
    cons: ["Does not address the underlying risk", "Risk may continue to escalate while monitored"]
  },
  Investigate: {
    estimatedCost: 0.15,
    estimatedBenefit: 0.35,
    estimatedRiskReduction: 0.2,
    operationalImpact: 0.05,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.85,
    pros: ["Gathers more evidence before committing to a remediation", "Low operational risk"],
    cons: ["Delays remediation", "Requires operator time"]
  },
  Escalate: {
    estimatedCost: 0.1,
    estimatedBenefit: 0.4,
    estimatedRiskReduction: 0.25,
    operationalImpact: 0.05,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.8,
    pros: ["Brings in additional expertise", "Preserves a clear audit trail"],
    cons: ["Adds latency to resolution", "Depends on responder availability"]
  },
  Notify: {
    estimatedCost: 0.05,
    estimatedBenefit: 0.3,
    estimatedRiskReduction: 0.15,
    operationalImpact: 0.02,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.85,
    pros: ["Keeps stakeholders informed", "Minimal disruption"],
    cons: ["Does not remediate the underlying risk directly"]
  },
  Restart: {
    estimatedCost: 0.25,
    estimatedBenefit: 0.7,
    estimatedRiskReduction: 0.6,
    operationalImpact: 0.35,
    estimatedDowntimeMinutes: 5,
    baseConfidence: 0.75,
    pros: ["Often resolves transient faults quickly", "Low cost relative to benefit"],
    cons: ["Brief service interruption", "May not fix a recurring root cause"]
  },
  Shutdown: {
    estimatedCost: 0.6,
    estimatedBenefit: 0.75,
    estimatedRiskReduction: 0.85,
    operationalImpact: 0.9,
    estimatedDowntimeMinutes: 60,
    baseConfidence: 0.7,
    pros: ["Eliminates risk exposure immediately", "Prevents further damage"],
    cons: ["Full loss of service availability", "High operational and business impact"]
  },
  Isolate: {
    estimatedCost: 0.4,
    estimatedBenefit: 0.65,
    estimatedRiskReduction: 0.7,
    operationalImpact: 0.55,
    estimatedDowntimeMinutes: 15,
    baseConfidence: 0.75,
    pros: ["Contains the risk without a full shutdown", "Limits blast radius"],
    cons: ["Partial service degradation", "May affect dependent systems"]
  },
  Quarantine: {
    estimatedCost: 0.35,
    estimatedBenefit: 0.6,
    estimatedRiskReduction: 0.65,
    operationalImpact: 0.5,
    estimatedDowntimeMinutes: 10,
    baseConfidence: 0.75,
    pros: ["Prevents spread while preserving forensic state", "Reversible"],
    cons: ["Reduces available capacity", "Requires follow-up remediation"]
  },
  Replace: {
    estimatedCost: 0.75,
    estimatedBenefit: 0.85,
    estimatedRiskReduction: 0.8,
    operationalImpact: 0.45,
    estimatedDowntimeMinutes: 45,
    baseConfidence: 0.7,
    pros: ["Directly addresses the root cause", "Long-lasting fix"],
    cons: ["High implementation cost", "Requires a spare component or capacity"]
  },
  Repair: {
    estimatedCost: 0.55,
    estimatedBenefit: 0.75,
    estimatedRiskReduction: 0.7,
    operationalImpact: 0.4,
    estimatedDowntimeMinutes: 30,
    baseConfidence: 0.65,
    pros: ["Addresses the root cause without a full replacement", "Lower cost than replacement"],
    cons: ["Can be time-consuming", "Effectiveness depends on the specific fault type"]
  },
  Reconfigure: {
    estimatedCost: 0.2,
    estimatedBenefit: 0.55,
    estimatedRiskReduction: 0.45,
    operationalImpact: 0.25,
    estimatedDowntimeMinutes: 10,
    baseConfidence: 0.7,
    pros: ["Often resolves misconfiguration-driven risk", "No hardware/component cost"],
    cons: ["Requires configuration expertise", "May introduce new configuration risk"]
  },
  Ignore: {
    estimatedCost: 0,
    estimatedBenefit: 0.05,
    estimatedRiskReduction: 0,
    operationalImpact: 0,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.95,
    pros: ["Zero cost, zero disruption"],
    cons: ["Risk remains completely unaddressed", "Not appropriate above LOW risk"]
  },
  ManualReview: {
    estimatedCost: 0.1,
    estimatedBenefit: 0.3,
    estimatedRiskReduction: 0.1,
    operationalImpact: 0.02,
    estimatedDowntimeMinutes: 0,
    baseConfidence: 0.85,
    pros: ["Ensures human judgement before any action is taken", "Low risk of unintended consequences"],
    cons: ["Slower than automated remediation", "Requires operator availability"]
  },
  TenantCustom: DEFAULT_DECISION_TYPE_PROFILE
};

/** Deterministic exact-match lookup, falling back to DEFAULT_DECISION_TYPE_PROFILE for any decisionType not in the table above. */
export function getDecisionTypeProfile(decisionType: string): DecisionTypeProfile {
  return DECISION_TYPE_PROFILES[decisionType] ?? DEFAULT_DECISION_TYPE_PROFILE;
}

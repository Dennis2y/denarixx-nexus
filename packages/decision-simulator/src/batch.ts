import type { SimulationOutcome, SimulationRiskInput } from "./simulate.js";
import { simulateDecision } from "./simulate.js";

/**
 * Runs simulateDecision once per decisionType - used by decision-engine
 * to pre-evaluate every candidate before ranking, so trade-off analysis
 * and reasoning traces can cite each option's simulated outcome, not just
 * its static profile numbers.
 */
export function simulateEachDecisionType(
  riskAssessment: SimulationRiskInput & { riskId: string },
  decisionTypes: string[]
): SimulationOutcome[] {
  return decisionTypes.map((decisionType) => simulateDecision(riskAssessment, decisionType));
}

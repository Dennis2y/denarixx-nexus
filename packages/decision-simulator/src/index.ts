/**
 * Deterministic what-if simulation for the Decision Intelligence Engine
 * (Phase 5 spec's "DECISION SIMULATOR" section). Every number and every
 * piece of prose this package returns is a pure function of its inputs
 * plus @denarixx/decision-ranking's fixed effectiveness profile table -
 * there is no randomness and no model inference anywhere in this
 * package, so re-running a simulation with the same risk assessment and
 * decisionType always produces byte-identical output.
 */
export const PACKAGE_NAME = "@denarixx/decision-simulator";

export { describeMagnitude, describeDowntime } from "./describe.js";
export type { SimulationRiskInput, SimulationOutcome } from "./simulate.js";
export { simulateDecision } from "./simulate.js";
export { simulateEachDecisionType } from "./batch.js";

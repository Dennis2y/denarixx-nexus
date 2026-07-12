export const PACKAGE_NAME = "@denarixx/decision-ranking";

export type { DecisionTypeProfile } from "./profile.js";
export { DECISION_TYPE_PROFILES, DEFAULT_DECISION_TYPE_PROFILE, getDecisionTypeProfile } from "./profile.js";

export type { RankingCandidate } from "./candidate.js";

export { DEFAULT_MAX_DOWNTIME_MINUTES, NEUTRAL_TENANT_PREFERENCE } from "./context.js";
export type { RankingContext } from "./context.js";

export type { RankingFactorBreakdown } from "./score.js";
export { computeFactorBreakdown, scoreCandidate } from "./score.js";

export type { RankedCandidate } from "./rank.js";
export { rankCandidates, toDecisionOption } from "./rank.js";

export { TRUST_SUBJECT_TYPES, trustSubjectTypeSchema } from "./subject.js";
export type { TrustSubjectType } from "./subject.js";

export { TRUST_LEVELS, trustLevelSchema } from "./level.js";
export type { TrustLevel } from "./level.js";

export { TRUST_DIMENSIONS, trustDimensionSchema, trustFactorSchema } from "./dimension.js";
export type { TrustDimension, TrustFactor } from "./dimension.js";

export {
  TRUST_CONFLICT_TYPES,
  trustConflictTypeSchema,
  TRUST_CONFLICT_SEVERITIES,
  trustConflictSeveritySchema,
  trustConflictSchema
} from "./conflict.js";
export type { TrustConflictType, TrustConflictSeverity, TrustConflict } from "./conflict.js";

export {
  trustScoringWeightsSchema,
  DEFAULT_TRUST_SCORING_WEIGHTS,
  trustLevelThresholdsSchema,
  DEFAULT_TRUST_LEVEL_THRESHOLDS,
  trustTenantConfigSchema,
  DEFAULT_TRUST_TENANT_CONFIG
} from "./scoringConfig.js";
export type { TrustScoringWeights, TrustLevelThresholds, TrustTenantConfig } from "./scoringConfig.js";

export { SOURCE_RELIABILITY_PROFILE } from "./sourceProfile.js";

export { trustAssessmentSchema } from "./report.js";
export type { TrustAssessment } from "./report.js";

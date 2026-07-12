import type { TrustAssessment, TrustTenantConfig } from "@denarixx/trust-models";
import type { TrustContext } from "./context.js";
import { buildTrustAssessment } from "./build.js";

/**
 * Deterministically re-derives a TrustAssessment for a historical context
 * snapshot without persisting anything - proves the trust pipeline is
 * reproducible for any past state, the same guarantee
 * @denarixx/explainability-engine's replayExplanation makes. Callers
 * reconstruct the historical `context` themselves (e.g. from a historical
 * ExplainabilityReport produced by explainability-engine's own replay);
 * this function never queries a database itself. Calling it twice with
 * the same context, `asOf`, and `config` always produces byte-identical
 * output.
 */
export function replayTrustAssessment(context: TrustContext, trustId: string, asOf: string, config: TrustTenantConfig): TrustAssessment {
  return buildTrustAssessment(context, trustId, asOf, config);
}

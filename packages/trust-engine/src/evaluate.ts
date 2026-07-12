import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { TrustAssessment, TrustTenantConfig } from "@denarixx/trust-models";
import { DEFAULT_TRUST_TENANT_CONFIG } from "@denarixx/trust-models";
import { gatherContextForRiskAssessment, gatherContextForDecisionAssessment } from "./context.js";
import { generateAndPersistTrustAssessment } from "./persist.js";

export interface GenerateTrustAssessmentOptions {
  now?: string;
  config?: Omit<TrustTenantConfig, "tenantId">;
}

function resolveConfig(tenant: TenantContext, options: GenerateTrustAssessmentOptions): TrustTenantConfig {
  return { tenantId: tenant.tenantId, ...(options.config ?? DEFAULT_TRUST_TENANT_CONFIG) };
}

/** Generates (or re-generates) the TrustAssessment for one risk assessment. Returns null when the risk assessment has no explanation yet (Phase 6 must run first) or does not exist for this tenant. */
export async function generateTrustAssessmentForRiskAssessment(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string,
  options: GenerateTrustAssessmentOptions = {}
): Promise<TrustAssessment | null> {
  const context = await gatherContextForRiskAssessment(db, tenant, riskAssessmentId);
  if (!context) return null;
  return generateAndPersistTrustAssessment(db, tenant, context, options.now ?? new Date().toISOString(), resolveConfig(tenant, options));
}

/** Generates (or re-generates) the TrustAssessment for one decision assessment. Returns null when the decision assessment has no explanation yet or does not exist for this tenant. */
export async function generateTrustAssessmentForDecisionAssessment(
  db: NexusDb,
  tenant: TenantContext,
  decisionAssessmentId: string,
  options: GenerateTrustAssessmentOptions = {}
): Promise<TrustAssessment | null> {
  const context = await gatherContextForDecisionAssessment(db, tenant, decisionAssessmentId);
  if (!context) return null;
  return generateAndPersistTrustAssessment(db, tenant, context, options.now ?? new Date().toISOString(), resolveConfig(tenant, options));
}

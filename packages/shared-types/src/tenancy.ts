/**
 * Every request that reaches NEXUS core logic must be resolved to a
 * TenantContext before it touches operational memory. This is the boundary
 * that enforces tenant isolation across the whole platform - packages that
 * accept raw tenantId strings instead of this type are a code smell.
 */
export interface TenantContext {
  tenantId: string;
  apiKeyId: string;
  edition: string;
}

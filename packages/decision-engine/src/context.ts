import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskAssessment } from "@denarixx/risk-models";
import { getRiskAssessment } from "@denarixx/risk-engine";
import type { PolicySystemContext, MaintenanceWindow } from "@denarixx/decision-policies";

export interface DecisionEvaluationContext {
  riskAssessment: RiskAssessment;
  system: PolicySystemContext | null;
  /**
   * Always empty in Phase 5 - no maintenance-window table exists in the
   * spec's 7-table list, so this is a documented scoped-down decision
   * (mirroring decision_evidence's own omission - see
   * decision_assessments' schema doc comment). The
   * inMaintenanceWindow policy condition and decision-simulator's
   * maintenance-window assumption text both already handle an empty
   * window list correctly (nothing is ever "in" an empty window list).
   * A dedicated maintenance_windows table/config surface is a natural
   * Phase 6+ extension.
   */
  maintenanceWindows: MaintenanceWindow[];
}

/**
 * Gathers everything a decision evaluation needs for one risk assessment:
 * the assessment itself (reusing @denarixx/risk-engine's own tenant-scoped,
 * evidence-hydrated read - decision-engine never re-implements risk
 * reads) and the owning system's criticality.
 */
export async function gatherDecisionEvaluationContext(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string
): Promise<DecisionEvaluationContext | null> {
  const riskAssessment = await getRiskAssessment(db, tenant, riskAssessmentId);
  if (!riskAssessment) return null;

  const [systemRow] = await db
    .select()
    .from(schema.systems)
    .where(and(eq(schema.systems.tenantId, tenant.tenantId), eq(schema.systems.systemKey, riskAssessment.systemId)));
  const system: PolicySystemContext | null = systemRow
    ? { systemId: riskAssessment.systemId, criticality: systemRow.criticality }
    : null;

  return { riskAssessment, system, maintenanceWindows: [] };
}

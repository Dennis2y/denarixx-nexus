/**
 * Historical risk replay CLI.
 *
 * Runs the exact same deterministic evaluateRiskForEvent function
 * (@denarixx/risk-engine) over already-ingested events, oldest first, for
 * one tenant - either to backfill risk assessments after adding/editing
 * rules, or to re-run evaluation with a corrected `now` for testing.
 * Safe to run repeatedly: persistMatchedRule's upsert-by-pattern semantics
 * mean re-evaluating an event that already produced an assessment updates
 * (never duplicates) that assessment, appending one more risk_history row.
 *
 * Usage:
 *   pnpm risk:replay -- --tenant=<tenant-slug> [--systemId=<id>] [--from=<ISO>] [--to=<ISO>]
 */
import { eq } from "drizzle-orm";
import { loadEnv } from "@denarixx/config";
import { createDatabaseClient, schema } from "@denarixx/database";
import { createRiskEngine } from "@denarixx/risk-engine";
import type { TenantContext } from "@denarixx/shared-types";

function parseArgs(argv: string[]): { tenantSlug?: string; systemId?: string; from?: string; to?: string } {
  const out: Record<string, string> = {};
  for (const arg of argv) {
    const match = /^--([a-zA-Z]+)=(.*)$/.exec(arg);
    if (match) out[match[1]!] = match[2]!;
  }
  return { tenantSlug: out.tenant, systemId: out.systemId, from: out.from, to: out.to };
}

async function main() {
  const { tenantSlug, systemId, from, to } = parseArgs(process.argv.slice(2));
  if (!tenantSlug) {
    console.error(
      "[nexus] usage: pnpm risk:replay -- --tenant=<tenant-slug> [--systemId=<id>] [--from=<ISO>] [--to=<ISO>]"
    );
    process.exit(1);
  }

  const env = loadEnv();
  const { db, queryClient } = createDatabaseClient(env.DATABASE_URL);

  const [tenantRow] = await db.select().from(schema.tenants).where(eq(schema.tenants.slug, tenantSlug));
  if (!tenantRow) {
    console.error(`[nexus] no tenant found with slug "${tenantSlug}"`);
    await queryClient.end();
    process.exit(1);
  }

  const [apiKeyRow] = await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.tenantId, tenantRow!.id));
  if (!apiKeyRow) {
    console.error(
      `[nexus] tenant "${tenantSlug}" has no API key to build a TenantContext from - replay needs at least one (even revoked keys work, since replay is a trusted operator action, not a live auth check).`
    );
    await queryClient.end();
    process.exit(1);
  }

  const tenant: TenantContext = { tenantId: tenantRow!.id, apiKeyId: apiKeyRow.id };
  const riskEngine = createRiskEngine(db);

  console.log(`[nexus] replaying historical risk evaluation for tenant "${tenantSlug}"...`);
  const result = await riskEngine.replayHistoricalEvaluation(tenant, {
    systemId,
    occurredFrom: from,
    occurredTo: to
  });

  console.log(
    `[nexus] replay complete: ${result.evaluatedEventCount} event(s) evaluated, ${result.assessments.length} assessment(s) touched.`
  );

  await queryClient.end();
}

main().catch((err) => {
  console.error("[nexus] risk replay failed:", err);
  process.exit(1);
});

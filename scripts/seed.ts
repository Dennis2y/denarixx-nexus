/**
 * Development seed script.
 *
 * Idempotent: safe to re-run. Ensures a "Local Development" tenant exists
 * and that it has an active API key matching NEXUS_DEV_SEED_API_KEY from
 * .env (or .env.example's default) - so `pnpm dev` + `curl` works
 * immediately without a manual setup step.
 *
 * Realistic demo data (systems, events, evidence) for the Software
 * Operations edition is Phase 6 scope - this script only seeds the
 * minimum needed to authenticate against the Event Gateway.
 */
import { eq } from "drizzle-orm";
import { loadEnv } from "@denarixx/config";
import { createDatabaseClient, schema } from "@denarixx/database";
import { hashApiKey } from "@denarixx/operational-memory";

const DEV_TENANT_SLUG = "local-development";

async function main() {
  const env = loadEnv();
  const seedKey = env.NEXUS_DEV_SEED_API_KEY;
  if (!seedKey) {
    console.error(
      "[nexus] NEXUS_DEV_SEED_API_KEY is not set in .env - nothing to seed an API key with. " +
        "Set it (see .env.example) and re-run."
    );
    process.exit(1);
  }

  const { db, queryClient } = createDatabaseClient(env.DATABASE_URL);

  let [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.slug, DEV_TENANT_SLUG));
  if (!tenant) {
    [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Local Development", slug: DEV_TENANT_SLUG })
      .returning();
    console.log(`[nexus] created tenant "${tenant!.name}" (${tenant!.id})`);
  } else {
    console.log(`[nexus] tenant "${tenant.name}" already exists (${tenant.id})`);
  }

  const keyHash = hashApiKey(seedKey);
  const [existingKey] = await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.keyHash, keyHash));

  if (!existingKey) {
    await db.insert(schema.apiKeys).values({
      tenantId: tenant!.id,
      keyHash,
      keyPrefix: seedKey.slice(0, 12),
      name: "Seeded dev key (NEXUS_DEV_SEED_API_KEY)"
    });
    console.log("[nexus] created API key matching NEXUS_DEV_SEED_API_KEY");
  } else {
    console.log("[nexus] API key matching NEXUS_DEV_SEED_API_KEY already exists");
  }

  console.log("[nexus] seed complete. Try:");
  console.log(
    `  curl -H "Authorization: Bearer ${seedKey}" http://localhost:4000/api/v1/events`
  );

  await queryClient.end();
}

main().catch((err) => {
  console.error("[nexus] seed failed:", err);
  process.exit(1);
});

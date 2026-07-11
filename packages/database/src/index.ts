/**
 * @denarixx/database
 *
 * Drizzle ORM schema, migrations, and typed query layer backing Operational Memory. Full schemas land in Phase 2.
 *
 * This package boundary is established in Phase 1 (monorepo foundation) so
 * that dependent packages/apps can reference a stable import path. The
 * package intentionally exposes only PACKAGE_NAME until its owning phase
 * lands - see denarixx-nexus/docs/roadmap.md for the phase plan.
 */
export const PACKAGE_NAME = "@denarixx/database" as const;

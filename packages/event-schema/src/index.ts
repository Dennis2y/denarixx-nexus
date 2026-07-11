/**
 * @denarixx/event-schema
 *
 * Shared Zod event contract (NexusEvent/NexusEvidence) used by every producer and consumer. Full schema implementation lands in Phase 2.
 *
 * This package boundary is established in Phase 1 (monorepo foundation) so
 * that dependent packages/apps can reference a stable import path. The
 * package intentionally exposes only PACKAGE_NAME until its owning phase
 * lands - see denarixx-nexus/docs/roadmap.md for the phase plan.
 */
export const PACKAGE_NAME = "@denarixx/event-schema" as const;

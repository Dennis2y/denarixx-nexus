/**
 * @denarixx/incident-intelligence
 *
 * Correlates related events into incidents and reconstructs timelines. Implemented in Phase 4.
 *
 * This package boundary is established in Phase 1 (monorepo foundation) so
 * that dependent packages/apps can reference a stable import path. The
 * package intentionally exposes only PACKAGE_NAME until its owning phase
 * lands - see denarixx-nexus/docs/roadmap.md for the phase plan.
 */
export const PACKAGE_NAME = "@denarixx/incident-intelligence" as const;

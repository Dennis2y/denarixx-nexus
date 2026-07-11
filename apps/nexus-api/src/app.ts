import Fastify from "fastify";
import cors from "@fastify/cors";
import type { NexusEnv } from "@denarixx/config";
import type pino from "pino";
import type { OperationalMemory } from "@denarixx/operational-memory";
import { requestContextPlugin } from "./plugins/request-context.js";
import { errorHandlerPlugin } from "./plugins/error-handler.js";
import { authPlugin } from "./plugins/auth.js";
import { healthRoutes } from "./routes/health.js";
import { eventRoutes } from "./routes/events.js";

export interface BuildAppDeps {
  memory: OperationalMemory;
  /** Cheap connectivity probe used by /ready - injected so tests can fake it. */
  checkDatabase: () => Promise<boolean>;
}

/**
 * Builds (but does not start) the Fastify instance. Kept separate from
 * main.ts so tests can build an app instance with `.inject()` without
 * binding a real TCP port, and so the database dependency is injected
 * rather than constructed here - tests pass a PGlite-backed memory
 * instance, production passes a real postgres-backed one.
 *
 * Return type is inferred (not annotated as FastifyInstance) because the
 * concrete instance created with `loggerInstance` has a more specific
 * logger generic than the default FastifyInstance<...> signature - forcing
 * the wider type here causes a spurious generic mismatch against fastify's
 * own withTypeProvider() overloads.
 */
export async function buildApp(env: NexusEnv, logger: pino.Logger, deps: BuildAppDeps) {
  const app = Fastify({
    loggerInstance: logger,
    bodyLimit: 2 * 1024 * 1024 // 2MB - generous for batch event submission, still bounded
  });

  app.decorate("memory", deps.memory);
  app.decorate("checkDatabase", deps.checkDatabase);

  await app.register(requestContextPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true
  });
  await app.register(authPlugin);

  await app.register(healthRoutes);
  await app.register(eventRoutes);

  return app;
}

import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import type { NexusEnv } from "@denarixx/config";
import type pino from "pino";
import type { OperationalMemory } from "@denarixx/operational-memory";
import type { IncidentIntelligence } from "@denarixx/incident-intelligence";
import type { RiskEngine } from "@denarixx/risk-engine";
import type { DecisionEngine } from "@denarixx/decision-engine";
import type { ExplainabilityEngine } from "@denarixx/explainability-engine";
import type { TrustEngine } from "@denarixx/trust-engine";
import { requestContextPlugin } from "./plugins/request-context.js";
import { errorHandlerPlugin } from "./plugins/error-handler.js";
import { authPlugin } from "./plugins/auth.js";
import { healthRoutes } from "./routes/health.js";
import { eventRoutes } from "./routes/events.js";
import { correlationRoutes } from "./routes/correlation.js";
import { riskRoutes } from "./routes/risk.js";
import { decisionRoutes } from "./routes/decision.js";
import { explainRoutes } from "./routes/explain.js";
import { trustRoutes } from "./routes/trust.js";
import { replayRoutes } from "./routes/replay.js";
import { metricsRoutes } from "./routes/metrics.js";
import { streamRoutes } from "./routes/stream.js";
import { createEventBroadcaster, type EventBroadcaster } from "./lib/eventBroadcaster.js";
import { createStreamProcessor, type StreamProcessor } from "./lib/streamProcessor.js";
import { createMetricsCollector, type MetricsCollector } from "./lib/metrics.js";

declare module "fastify" {
  interface FastifyInstance {
    incidentIntelligence: IncidentIntelligence;
    riskEngine: RiskEngine;
    decisionEngine: DecisionEngine;
    explainabilityEngine: ExplainabilityEngine;
    trustEngine: TrustEngine;
    broadcaster: EventBroadcaster;
    streamProcessor: StreamProcessor;
    metrics: MetricsCollector;
  }
}

export interface BuildAppDeps {
  memory: OperationalMemory;
  incidentIntelligence: IncidentIntelligence;
  riskEngine: RiskEngine;
  decisionEngine: DecisionEngine;
  explainabilityEngine: ExplainabilityEngine;
  trustEngine: TrustEngine;
  /** Cheap connectivity probe used by /ready - injected so tests can fake it. */
  checkDatabase: () => Promise<boolean>;
  /** Overridable so SSE/WS heartbeat tests don't have to wait 15 real seconds. */
  streamHeartbeatIntervalMs?: number;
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
  app.decorate("incidentIntelligence", deps.incidentIntelligence);
  app.decorate("riskEngine", deps.riskEngine);
  app.decorate("decisionEngine", deps.decisionEngine);
  app.decorate("explainabilityEngine", deps.explainabilityEngine);
  app.decorate("trustEngine", deps.trustEngine);
  app.decorate("checkDatabase", deps.checkDatabase);

  const broadcaster = createEventBroadcaster();
  const metrics = createMetricsCollector();
  const streamProcessor = createStreamProcessor({
    incidentIntelligence: deps.incidentIntelligence,
    broadcaster,
    metrics,
    logger
  });

  app.decorate("broadcaster", broadcaster);
  app.decorate("streamProcessor", streamProcessor);
  app.decorate("metrics", metrics);

  app.addHook("onClose", async () => {
    streamProcessor.stop();
  });

  await app.register(requestContextPlugin);
  await app.register(errorHandlerPlugin);
  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true
  });
  await app.register(websocket);
  await app.register(authPlugin);

  await app.register(healthRoutes);
  await app.register(eventRoutes);
  await app.register(correlationRoutes);
  await app.register(riskRoutes);
  await app.register(decisionRoutes);
  await app.register(explainRoutes);
  await app.register(trustRoutes);
  await app.register(replayRoutes);
  await app.register(metricsRoutes);
  await app.register(streamRoutes, { heartbeatIntervalMs: deps.streamHeartbeatIntervalMs });

  return app;
}

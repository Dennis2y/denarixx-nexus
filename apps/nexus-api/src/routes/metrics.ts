import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess } from "@denarixx/shared-types";
import type { MetricsSnapshot } from "../lib/metrics.js";

/**
 * GET /api/v1/metrics - unauthenticated, like /health and /ready (see
 * plugins/auth.ts). Reports real, directly-measured counters and gauges
 * from this process only (events/sec, correlations/sec, connected stream
 * clients, queue depth, dropped jobs, average latencies) - nothing here is
 * inferred or aggregated across a fleet; this is a single-instance
 * in-process snapshot; see docs/architecture.md for the scaling
 * implication of that.
 */
export const metricsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/metrics", async (_request, reply) => {
    const body: ApiSuccess<MetricsSnapshot> = { success: true, data: app.metrics.snapshot() };
    return reply.status(200).send(body);
  });
};

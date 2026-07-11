import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess } from "@denarixx/shared-types";

interface HealthPayload {
  status: "ok";
  uptimeSeconds: number;
}

interface ReadinessPayload {
  status: "ready" | "degraded";
  checks: Record<string, "ok" | "unknown" | "failed">;
}

/**
 * /health: is the process alive (for orchestrators / load balancers).
 * /ready: is the process able to serve real traffic. The database check is
 * "unknown" until @denarixx/database lands its connection pool in Phase 2 -
 * this endpoint is wired now so nothing has to change shape later, only the
 * "unknown" -> real check swap.
 */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get("/health", async () => {
    const body: ApiSuccess<HealthPayload> = {
      success: true,
      data: { status: "ok", uptimeSeconds: Math.round(process.uptime()) }
    };
    return body;
  });

  app.get("/ready", async () => {
    const body: ApiSuccess<ReadinessPayload> = {
      success: true,
      data: {
        status: "degraded",
        checks: {
          process: "ok",
          database: "unknown"
        }
      }
    };
    return body;
  });
};

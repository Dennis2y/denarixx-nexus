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
 * /health: is the process alive (for orchestrators / load balancers) - does
 * not touch the database.
 * /ready: is the process able to serve real traffic - runs the injected
 * `checkDatabase` probe (a cheap `SELECT 1`) so a real outage is reflected
 * here instead of reporting "ok" while every event submission would fail.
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
    const databaseOk = await app.checkDatabase().catch(() => false);
    const body: ApiSuccess<ReadinessPayload> = {
      success: true,
      data: {
        status: databaseOk ? "ready" : "degraded",
        checks: {
          process: "ok",
          database: databaseOk ? "ok" : "failed"
        }
      }
    };
    return body;
  });
};

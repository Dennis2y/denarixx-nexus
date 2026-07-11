import { describe, expect, it } from "vitest";
import pino from "pino";
import { buildApp } from "../app.js";
import { __resetEnvCacheForTests, loadEnv } from "@denarixx/config";

const testEnv = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://nexus:pw@localhost:5432/nexus",
  NEXUS_API_PORT: "4000",
  NEXUS_API_HOST: "0.0.0.0",
  CORS_ORIGIN: "http://localhost:5173",
  NEXUS_WORKER_POLL_INTERVAL_MS: "2000"
};

describe("GET /health", () => {
  it("reports ok status and uptime", async () => {
    __resetEnvCacheForTests();
    const env = loadEnv(testEnv);
    const app = await buildApp(env, pino({ level: "silent" }));

    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(typeof body.data.uptimeSeconds).toBe("number");
    await app.close();
  });

  it("attaches a request id header to every response", async () => {
    __resetEnvCacheForTests();
    const env = loadEnv(testEnv);
    const app = await buildApp(env, pino({ level: "silent" }));

    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.headers["x-request-id"]).toBeTruthy();
    await app.close();
  });
});

describe("GET /ready", () => {
  it("reports degraded status until the database check is implemented in Phase 2", async () => {
    __resetEnvCacheForTests();
    const env = loadEnv(testEnv);
    const app = await buildApp(env, pino({ level: "silent" }));

    const response = await app.inject({ method: "GET", url: "/ready" });
    const body = response.json();
    expect(body.data.status).toBe("degraded");
    expect(body.data.checks.database).toBe("unknown");
    await app.close();
  });
});

describe("unknown routes", () => {
  it("returns a consistent ApiError envelope with a request id", async () => {
    __resetEnvCacheForTests();
    const env = loadEnv(testEnv);
    const app = await buildApp(env, pino({ level: "silent" }));

    const response = await app.inject({ method: "GET", url: "/does-not-exist" });
    expect(response.statusCode).toBe(404);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBeTruthy();
    await app.close();
  });
});

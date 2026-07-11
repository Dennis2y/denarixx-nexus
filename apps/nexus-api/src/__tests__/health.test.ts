import { describe, expect, it, afterEach } from "vitest";
import { createTestApp, authHeader } from "./testApp.js";

describe("GET /health", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("reports ok status and uptime, unauthenticated", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(typeof body.data.uptimeSeconds).toBe("number");
  });

  it("attaches a request id header to every response", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.headers["x-request-id"]).toBeTruthy();
  });
});

describe("GET /ready", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("reports ready when the database check succeeds, unauthenticated", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "GET", url: "/ready" });
    const body = response.json();
    expect(body.data.status).toBe("ready");
    expect(body.data.checks.database).toBe("ok");
  });
});

describe("unknown routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("401s an unauthenticated request before it can reach the not-found handler", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "GET", url: "/does-not-exist" });
    expect(response.statusCode).toBe(401);
  });

  it("returns a consistent 404 ApiError envelope for an authenticated request to an unknown route", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: "/does-not-exist",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBeTruthy();
  });
});

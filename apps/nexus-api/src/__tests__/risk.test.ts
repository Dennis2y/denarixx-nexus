import { randomUUID } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import { createTestApp, authHeader } from "./testApp.js";

function validEventBody(tenantId: string, overrides: Record<string, unknown> = {}) {
  return {
    eventId: randomUUID(),
    tenantId,
    systemId: "reactor-control",
    source: "sensor-array",
    edition: "software-operations",
    eventType: "sensor.reading",
    occurredAt: new Date().toISOString(),
    severity: "critical",
    title: "Sensor reading",
    description: "routine sensor reading",
    payload: {},
    evidence: [],
    tags: [],
    ...overrides
  };
}

async function ingestEvent(app: Awaited<ReturnType<typeof createTestApp>>["app"], apiKeyPlaintext: string, tenantId: string, overrides: Record<string, unknown> = {}) {
  const body = validEventBody(tenantId, overrides);
  const response = await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body });
  expect(response.statusCode).toBe(201);
  return body.eventId as string;
}

describe("risk routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("POST /api/v1/risk/evaluate evaluates a single event and returns at least one assessment (default rules are pre-seeded for every test tenant)", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const eventId = await ingestEvent(app, apiKeyPlaintext, tenantId);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventId }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);

    const assessment = body.data[0];
    expect(assessment.tenantId).toBe(tenantId);
    expect(assessment.contributingEvents).toContain(eventId);
    expect(assessment.supportingEvidence.length).toBeGreaterThan(0);
    expect(assessment.reasoningTrace.length).toBeGreaterThan(0);
    expect(typeof assessment.summary).toBe("string");
    expect(assessment.summary.length).toBeGreaterThan(0);
    expect(typeof assessment.recommendation).toBe("string");
    expect(["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).toContain(assessment.riskLevel);
  });

  it("POST /api/v1/risk/evaluate/batch evaluates multiple events in one call", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const eventIdA = await ingestEvent(app, apiKeyPlaintext, tenantId);
    const eventIdB = await ingestEvent(app, apiKeyPlaintext, tenantId);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate/batch",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventIds: [eventIdA, eventIdB] }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("POST /api/v1/risk/evaluate rejects a malformed body with 400 VALIDATION_ERROR", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventId: "not-a-uuid" }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/v1/risk/evaluate/batch rejects an empty eventIds array", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate/batch",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventIds: [] }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/risk lists assessments with pagination and filters by the level the deterministic scorer actually produced", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const eventId = await ingestEvent(app, apiKeyPlaintext, tenantId);
    await app.inject({ method: "POST", url: "/api/v1/risk/evaluate", headers: authHeader(apiKeyPlaintext), payload: { eventId } });

    const listResponse = await app.inject({ method: "GET", url: "/api/v1/risk?page=1&pageSize=20", headers: authHeader(apiKeyPlaintext) });
    expect(listResponse.statusCode).toBe(200);
    const listBody = listResponse.json();
    expect(listBody.data.length).toBeGreaterThan(0);
    expect(listBody.meta.pagination).toBeDefined();

    // Filter by whatever level the deterministic scorer actually produced
    // for this event - the specific band is risk-scoring's own concern
    // (already covered by its unit tests); this just proves the filter works.
    const actualLevel = listBody.data[0].riskLevel;
    const filteredResponse = await app.inject({
      method: "GET",
      url: `/api/v1/risk?riskLevel=${actualLevel}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(filteredResponse.statusCode).toBe(200);
    const filteredBody = filteredResponse.json();
    expect(filteredBody.data.length).toBeGreaterThan(0);
    for (const item of filteredBody.data) {
      expect(item.riskLevel).toBe(actualLevel);
    }
  });

  it("GET /api/v1/risk rejects an invalid query with 400 VALIDATION_ERROR", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "GET", url: "/api/v1/risk?riskLevel=NOT_A_LEVEL", headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/risk/:riskId, /evidence, and /history return the full assessment detail, and 404 for an unknown id", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const eventId = await ingestEvent(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventId }
    });
    const riskId: string = evaluateResponse.json().data[0].riskId;

    const detailResponse = await app.inject({ method: "GET", url: `/api/v1/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json().data.riskId).toBe(riskId);

    const evidenceResponse = await app.inject({ method: "GET", url: `/api/v1/risk/${riskId}/evidence`, headers: authHeader(apiKeyPlaintext) });
    expect(evidenceResponse.statusCode).toBe(200);
    expect(evidenceResponse.json().data.length).toBeGreaterThan(0);

    const historyResponse = await app.inject({ method: "GET", url: `/api/v1/risk/${riskId}/history`, headers: authHeader(apiKeyPlaintext) });
    expect(historyResponse.statusCode).toBe(200);
    expect(historyResponse.json().data.length).toBeGreaterThan(0);

    const unknownId = "00000000-0000-0000-0000-000000000000";
    for (const suffix of ["", "/evidence", "/history"]) {
      const notFound = await app.inject({ method: "GET", url: `/api/v1/risk/${unknownId}${suffix}`, headers: authHeader(apiKeyPlaintext) });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json().error.code).toBe("NOT_FOUND");
    }
  });

  it("enforces tenant isolation - another tenant's API key cannot reach a risk assessment, its evidence, or its history", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const eventId = await ingestEvent(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/risk/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { eventId }
    });
    const riskId: string = evaluateResponse.json().data[0].riskId;

    for (const suffix of ["", "/evidence", "/history"]) {
      const crossTenant = await app.inject({
        method: "GET",
        url: `/api/v1/risk/${riskId}${suffix}`,
        headers: authHeader(otherTenantApiKeyPlaintext)
      });
      expect(crossTenant.statusCode).toBe(404);
    }

    const listResponse = await app.inject({ method: "GET", url: "/api/v1/risk", headers: authHeader(otherTenantApiKeyPlaintext) });
    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().data).toHaveLength(0);
  });

  it("rejects unauthenticated requests to every risk route with 401", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const routes: Array<{ method: "GET" | "POST"; url: string }> = [
      { method: "POST", url: "/api/v1/risk/evaluate" },
      { method: "POST", url: "/api/v1/risk/evaluate/batch" },
      { method: "GET", url: "/api/v1/risk" },
      { method: "GET", url: "/api/v1/risk/00000000-0000-0000-0000-000000000000" },
      { method: "GET", url: "/api/v1/risk/00000000-0000-0000-0000-000000000000/evidence" },
      { method: "GET", url: "/api/v1/risk/00000000-0000-0000-0000-000000000000/history" }
    ];

    for (const route of routes) {
      const response = await app.inject({ method: route.method, url: route.url });
      expect(response.statusCode).toBe(401);
    }
  });
});

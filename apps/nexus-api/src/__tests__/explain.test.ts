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

async function createRiskAssessment(app: Awaited<ReturnType<typeof createTestApp>>["app"], apiKeyPlaintext: string, tenantId: string) {
  const eventId = await ingestEvent(app, apiKeyPlaintext, tenantId);
  const response = await app.inject({ method: "POST", url: "/api/v1/risk/evaluate", headers: authHeader(apiKeyPlaintext), payload: { eventId } });
  expect(response.statusCode).toBe(200);
  const riskId: string = response.json().data[0].riskId;
  return riskId;
}

async function createDecisionAssessment(app: Awaited<ReturnType<typeof createTestApp>>["app"], apiKeyPlaintext: string, tenantId: string) {
  const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/decision/evaluate",
    headers: authHeader(apiKeyPlaintext),
    payload: { riskAssessmentId: riskId }
  });
  expect(response.statusCode).toBe(200);
  const decisionId: string = response.json().data.decisionId;
  return { riskId, decisionId };
}

describe("explain routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("POST /api/v1/explain/risk/:riskAssessmentId generates a full explanation for a risk assessment", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/explain/risk/${riskId}`,
      headers: authHeader(apiKeyPlaintext)
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.subjectType).toBe("risk_assessment");
    expect(body.data.riskAssessmentId).toBe(riskId);
    expect(body.data.reasoningChain.length).toBeGreaterThan(0);
    expect(body.data.evidenceLinks.length).toBeGreaterThan(0);
    expect(body.data.visualGraphs).toHaveLength(5);
  });

  it("POST /api/v1/explain/risk/:riskAssessmentId returns 404 for an unknown risk assessment", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/explain/risk/${randomUUID()}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });

  it("POST /api/v1/explain/decision/:decisionAssessmentId generates a full explanation covering risk and decision reasoning", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const { riskId, decisionId } = await createDecisionAssessment(app, apiKeyPlaintext, tenantId);
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/explain/decision/${decisionId}`,
      headers: authHeader(apiKeyPlaintext)
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.subjectType).toBe("decision_assessment");
    expect(body.data.decisionAssessmentId).toBe(decisionId);
    expect(body.data.riskAssessmentId).toBe(riskId);
    expect(body.data.reasoningChain.map((s: { traceType: string }) => s.traceType)).toContain("decision");
  });

  it("GET /api/v1/explain lists explanations with pagination", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await app.inject({ method: "POST", url: `/api/v1/explain/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });

    const response = await app.inject({ method: "GET", url: "/api/v1/explain?page=1&pageSize=10", headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.length).toBeGreaterThanOrEqual(1);
    expect(body.meta.pagination.page).toBe(1);
  });

  it("GET /api/v1/explain/:explanationId returns the full report, and 404 for an unknown id", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const generateResponse = await app.inject({
      method: "POST",
      url: `/api/v1/explain/risk/${riskId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    const explanationId: string = generateResponse.json().data.explanationId;

    const getResponse = await app.inject({ method: "GET", url: `/api/v1/explain/${explanationId}`, headers: authHeader(apiKeyPlaintext) });
    expect(getResponse.statusCode).toBe(200);
    expect(getResponse.json().data.explanationId).toBe(explanationId);

    const notFoundResponse = await app.inject({ method: "GET", url: `/api/v1/explain/${randomUUID()}`, headers: authHeader(apiKeyPlaintext) });
    expect(notFoundResponse.statusCode).toBe(404);
  });

  it("GET /api/v1/explain/:explanationId/reasoning and /evidence return real, populated arrays", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const generateResponse = await app.inject({
      method: "POST",
      url: `/api/v1/explain/risk/${riskId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    const explanationId: string = generateResponse.json().data.explanationId;

    const reasoningResponse = await app.inject({
      method: "GET",
      url: `/api/v1/explain/${explanationId}/reasoning`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(reasoningResponse.statusCode).toBe(200);
    expect(reasoningResponse.json().data.length).toBeGreaterThan(0);

    const evidenceResponse = await app.inject({
      method: "GET",
      url: `/api/v1/explain/${explanationId}/evidence`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(evidenceResponse.statusCode).toBe(200);
    expect(evidenceResponse.json().data.length).toBeGreaterThan(0);
  });

  it("enforces tenant isolation - another tenant's api key cannot read a report by id", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const generateResponse = await app.inject({
      method: "POST",
      url: `/api/v1/explain/risk/${riskId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    const explanationId: string = generateResponse.json().data.explanationId;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/explain/${explanationId}`,
      headers: authHeader(otherTenantApiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });
});

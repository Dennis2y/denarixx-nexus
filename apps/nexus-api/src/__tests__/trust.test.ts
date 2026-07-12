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

async function explainRisk(app: Awaited<ReturnType<typeof createTestApp>>["app"], apiKeyPlaintext: string, riskId: string) {
  const response = await app.inject({ method: "POST", url: `/api/v1/explain/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
  expect(response.statusCode).toBe(200);
}

async function explainDecision(app: Awaited<ReturnType<typeof createTestApp>>["app"], apiKeyPlaintext: string, decisionId: string) {
  const response = await app.inject({ method: "POST", url: `/api/v1/explain/decision/${decisionId}`, headers: authHeader(apiKeyPlaintext) });
  expect(response.statusCode).toBe(200);
}

describe("trust routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("POST /api/v1/trust/risk/:riskAssessmentId returns 404 when the risk assessment has not been explained yet", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const response = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(404);
  });

  it("POST /api/v1/trust/risk/:riskAssessmentId generates a full trust assessment once explained", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await explainRisk(app, apiKeyPlaintext, riskId);

    const response = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.subjectType).toBe("risk_assessment");
    expect(body.data.riskAssessmentId).toBe(riskId);
    expect(body.data.factors).toHaveLength(5);
    expect(body.data.trustScore).toBeGreaterThanOrEqual(0);
    expect(body.data.trustScore).toBeLessThanOrEqual(1);
  });

  it("POST /api/v1/trust/risk/:riskAssessmentId returns 404 for an unknown risk assessment", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${randomUUID()}`, headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(404);
  });

  it("POST /api/v1/trust/decision/:decisionAssessmentId generates a trust assessment covering the decision", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const { riskId, decisionId } = await createDecisionAssessment(app, apiKeyPlaintext, tenantId);
    await explainDecision(app, apiKeyPlaintext, decisionId);

    const response = await app.inject({ method: "POST", url: `/api/v1/trust/decision/${decisionId}`, headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.subjectType).toBe("decision_assessment");
    expect(body.data.decisionAssessmentId).toBe(decisionId);
    expect(body.data.riskAssessmentId).toBe(riskId);
  });

  it("GET /api/v1/trust lists trust assessments with pagination", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await explainRisk(app, apiKeyPlaintext, riskId);
    await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });

    const response = await app.inject({ method: "GET", url: "/api/v1/trust?page=1&pageSize=10", headers: authHeader(apiKeyPlaintext) });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.length).toBeGreaterThanOrEqual(1);
    expect(body.meta.pagination.page).toBe(1);
  });

  it("GET /api/v1/trust/:trustId returns the full assessment, and 404 for an unknown id", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await explainRisk(app, apiKeyPlaintext, riskId);
    const generateResponse = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    const trustId: string = generateResponse.json().data.trustId;

    const getResponse = await app.inject({ method: "GET", url: `/api/v1/trust/${trustId}`, headers: authHeader(apiKeyPlaintext) });
    expect(getResponse.statusCode).toBe(200);
    expect(getResponse.json().data.trustId).toBe(trustId);

    const notFoundResponse = await app.inject({ method: "GET", url: `/api/v1/trust/${randomUUID()}`, headers: authHeader(apiKeyPlaintext) });
    expect(notFoundResponse.statusCode).toBe(404);
  });

  it("GET /api/v1/trust/:trustId/factors and /conflicts return real arrays", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await explainRisk(app, apiKeyPlaintext, riskId);
    const generateResponse = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    const trustId: string = generateResponse.json().data.trustId;

    const factorsResponse = await app.inject({ method: "GET", url: `/api/v1/trust/${trustId}/factors`, headers: authHeader(apiKeyPlaintext) });
    expect(factorsResponse.statusCode).toBe(200);
    expect(factorsResponse.json().data).toHaveLength(5);

    const conflictsResponse = await app.inject({ method: "GET", url: `/api/v1/trust/${trustId}/conflicts`, headers: authHeader(apiKeyPlaintext) });
    expect(conflictsResponse.statusCode).toBe(200);
    expect(Array.isArray(conflictsResponse.json().data)).toBe(true);

    const notFoundFactors = await app.inject({
      method: "GET",
      url: `/api/v1/trust/${randomUUID()}/factors`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(notFoundFactors.statusCode).toBe(404);
  });

  it("enforces tenant isolation - another tenant's api key cannot read a trust assessment by id", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await explainRisk(app, apiKeyPlaintext, riskId);
    const generateResponse = await app.inject({ method: "POST", url: `/api/v1/trust/risk/${riskId}`, headers: authHeader(apiKeyPlaintext) });
    const trustId: string = generateResponse.json().data.trustId;

    const response = await app.inject({ method: "GET", url: `/api/v1/trust/${trustId}`, headers: authHeader(otherTenantApiKeyPlaintext) });
    expect(response.statusCode).toBe(404);
  });
});

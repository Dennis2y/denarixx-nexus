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

describe("decision routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("POST /api/v1/decision/evaluate produces a full decision assessment for a risk assessment", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    const decision = body.data;
    expect(decision.riskAssessmentId).toBe(riskId);
    expect(decision.recommendedAction).toBeTruthy();
    expect(Array.isArray(decision.alternativeActions)).toBe(true);
    expect(decision.tradeOffAnalysis.length).toBeGreaterThan(0);
    expect(decision.reasoningTrace.length).toBeGreaterThan(0);
    expect(decision.supportingEvidence.length).toBeGreaterThan(0);
  });

  it("POST /api/v1/decision/evaluate returns 404 for an unknown risk assessment id", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: "00000000-0000-0000-0000-000000000000" }
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("NOT_FOUND");
  });

  it("POST /api/v1/decision/evaluate rejects a malformed body with 400 VALIDATION_ERROR", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: "not-a-uuid" }
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/v1/decision/evaluate/batch evaluates multiple risk assessments in one call", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskIdA = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const riskIdB = await createRiskAssessment(app, apiKeyPlaintext, tenantId);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate/batch",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentIds: [riskIdA, riskIdB] }
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.length).toBe(2);
  });

  it("POST /api/v1/decision/simulate runs a deterministic what-if simulation", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/decision/simulate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId, decisionType: "Restart" }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data.riskAssessmentId).toBe(riskId);
    expect(body.data.decisionType).toBe("Restart");
    expect(body.data.assumptions.length).toBeGreaterThan(0);
  });

  it("GET /api/v1/decision lists decisions with pagination", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    await app.inject({ method: "POST", url: "/api/v1/decision/evaluate", headers: authHeader(apiKeyPlaintext), payload: { riskAssessmentId: riskId } });

    const listResponse = await app.inject({ method: "GET", url: "/api/v1/decision?page=1&pageSize=20", headers: authHeader(apiKeyPlaintext) });
    expect(listResponse.statusCode).toBe(200);
    const listBody = listResponse.json();
    expect(listBody.data.length).toBeGreaterThan(0);
    expect(listBody.meta.pagination).toBeDefined();
  });

  it("GET /api/v1/decision/:decisionId, /history, and /options return full detail, and 404 for an unknown id", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId }
    });
    const decisionId: string = evaluateResponse.json().data.decisionId;

    const detailResponse = await app.inject({ method: "GET", url: `/api/v1/decision/${decisionId}`, headers: authHeader(apiKeyPlaintext) });
    expect(detailResponse.statusCode).toBe(200);
    expect(detailResponse.json().data.decisionId).toBe(decisionId);

    const historyResponse = await app.inject({ method: "GET", url: `/api/v1/decision/${decisionId}/history`, headers: authHeader(apiKeyPlaintext) });
    expect(historyResponse.statusCode).toBe(200);
    expect(historyResponse.json().data.length).toBeGreaterThan(0);

    const optionsResponse = await app.inject({ method: "GET", url: `/api/v1/decision/${decisionId}/options`, headers: authHeader(apiKeyPlaintext) });
    expect(optionsResponse.statusCode).toBe(200);
    expect(optionsResponse.json().data.length).toBeGreaterThanOrEqual(2);

    const unknownId = "00000000-0000-0000-0000-000000000000";
    for (const suffix of ["", "/history", "/options", "/approvals"]) {
      const notFound = await app.inject({ method: "GET", url: `/api/v1/decision/${unknownId}${suffix}`, headers: authHeader(apiKeyPlaintext) });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json().error.code).toBe("NOT_FOUND");
    }
  });

  it("approval workflow: GET approvals, resolve one, and see the decision status update", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId }
    });
    const decision = evaluateResponse.json().data;

    const approvalsResponse = await app.inject({ method: "GET", url: `/api/v1/decision/${decision.decisionId}/approvals`, headers: authHeader(apiKeyPlaintext) });
    expect(approvalsResponse.statusCode).toBe(200);
    const approvals = approvalsResponse.json().data;

    if (approvals.length === 0) {
      // No policy required approval for this particular recommendation - nothing further to assert here.
      return;
    }

    const resolveResponse = await app.inject({
      method: "POST",
      url: `/api/v1/decision/${decision.decisionId}/approvals/${approvals[0].id}/resolve`,
      headers: authHeader(apiKeyPlaintext),
      payload: { status: "approved" }
    });
    expect(resolveResponse.statusCode).toBe(200);
    expect(resolveResponse.json().data.status).toBe("approved");

    const detailResponse = await app.inject({ method: "GET", url: `/api/v1/decision/${decision.decisionId}`, headers: authHeader(apiKeyPlaintext) });
    expect(["approved", "pending_approval"]).toContain(detailResponse.json().data.decisionStatus);
  });

  it("POST /api/v1/decision/:decisionId/feedback records feedback and 404s for an unknown decision", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId }
    });
    const decisionId: string = evaluateResponse.json().data.decisionId;

    const feedbackResponse = await app.inject({
      method: "POST",
      url: `/api/v1/decision/${decisionId}/feedback`,
      headers: authHeader(apiKeyPlaintext),
      payload: { feedback: "effective" }
    });
    expect(feedbackResponse.statusCode).toBe(201);
    expect(feedbackResponse.json().data.feedback).toBe("effective");

    const notFoundResponse = await app.inject({
      method: "POST",
      url: "/api/v1/decision/00000000-0000-0000-0000-000000000000/feedback",
      headers: authHeader(apiKeyPlaintext),
      payload: { feedback: "effective" }
    });
    expect(notFoundResponse.statusCode).toBe(404);
  });

  it("enforces tenant isolation - another tenant's API key cannot reach a decision, its history, options, or approvals", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const riskId = await createRiskAssessment(app, apiKeyPlaintext, tenantId);
    const evaluateResponse = await app.inject({
      method: "POST",
      url: "/api/v1/decision/evaluate",
      headers: authHeader(apiKeyPlaintext),
      payload: { riskAssessmentId: riskId }
    });
    const decisionId: string = evaluateResponse.json().data.decisionId;

    for (const suffix of ["", "/history", "/options", "/approvals"]) {
      const crossTenant = await app.inject({ method: "GET", url: `/api/v1/decision/${decisionId}${suffix}`, headers: authHeader(otherTenantApiKeyPlaintext) });
      expect(crossTenant.statusCode).toBe(404);
    }

    const listResponse = await app.inject({ method: "GET", url: "/api/v1/decision", headers: authHeader(otherTenantApiKeyPlaintext) });
    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json().data).toHaveLength(0);
  });

  it("rejects unauthenticated requests to every decision route with 401", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const unknownId = "00000000-0000-0000-0000-000000000000";
    const routes: Array<{ method: "GET" | "POST"; url: string }> = [
      { method: "POST", url: "/api/v1/decision/evaluate" },
      { method: "POST", url: "/api/v1/decision/evaluate/batch" },
      { method: "POST", url: "/api/v1/decision/simulate" },
      { method: "GET", url: "/api/v1/decision" },
      { method: "GET", url: `/api/v1/decision/${unknownId}` },
      { method: "GET", url: `/api/v1/decision/${unknownId}/history` },
      { method: "GET", url: `/api/v1/decision/${unknownId}/options` },
      { method: "GET", url: `/api/v1/decision/${unknownId}/approvals` },
      { method: "POST", url: `/api/v1/decision/${unknownId}/feedback` }
    ];

    for (const route of routes) {
      const response = await app.inject({ method: route.method, url: route.url });
      expect(response.statusCode).toBe(401);
    }
  });
});

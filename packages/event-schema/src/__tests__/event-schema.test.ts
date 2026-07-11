import { describe, expect, it } from "vitest";
import { nexusEventSchema, nexusEventInputSchema, nexusEventBatchInputSchema } from "../event.js";

function validInput() {
  return {
    eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    tenantId: "tenant-1",
    systemId: "checkout-api",
    source: "github-actions",
    edition: "software-operations",
    eventType: "deployment.completed",
    occurredAt: "2026-07-11T09:00:00.000Z",
    severity: "info",
    title: "Deployment 1.8.4 completed",
    description: "Deployment finished with no errors.",
    payload: { version: "1.8.4" },
    evidence: [],
    tags: ["deployment"]
  };
}

describe("nexusEventInputSchema", () => {
  it("accepts a well-formed event", () => {
    const result = nexusEventInputSchema.safeParse(validInput());
    expect(result.success).toBe(true);
  });

  it("rejects a missing required field", () => {
    const { title: _drop, ...rest } = validInput();
    const result = nexusEventInputSchema.safeParse(rest);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join(".") === "title")).toBe(true);
    }
  });

  it("rejects a non-UUID eventId", () => {
    const result = nexusEventInputSchema.safeParse({ ...validInput(), eventId: "not-a-uuid" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid severity", () => {
    const result = nexusEventInputSchema.safeParse({ ...validInput(), severity: "catastrophic" });
    expect(result.success).toBe(false);
  });

  it("rejects an unparseable occurredAt", () => {
    const result = nexusEventInputSchema.safeParse({ ...validInput(), occurredAt: "not-a-date" });
    expect(result.success).toBe(false);
  });

  it("rejects unknown top-level fields", () => {
    const result = nexusEventInputSchema.safeParse({ ...validInput(), extraField: "oops" });
    expect(result.success).toBe(false);
  });

  it("rejects receivedAt on input (server-assigned only)", () => {
    // receivedAt is not part of the input schema at all - if a producer sends
    // it, strict() on the full schema is not in play here since this is the
    // *input* schema (an Omit), so an extra receivedAt is simply an unknown
    // field and must be rejected the same as any other typo.
    const result = nexusEventInputSchema.safeParse({
      ...validInput(),
      receivedAt: "2026-07-11T09:00:01.000Z"
    });
    expect(result.success).toBe(false);
  });

  it("accepts optional correlation-hint fields (entityId/deviceId/sessionId/traceId/requestId)", () => {
    const result = nexusEventInputSchema.safeParse({
      ...validInput(),
      entityId: "entity-42",
      deviceId: "device-7",
      sessionId: "session-abc",
      traceId: "trace-xyz",
      requestId: "req-123"
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.entityId).toBe("entity-42");
    }
  });

  it("is valid without any correlation-hint fields (fully optional)", () => {
    const result = nexusEventInputSchema.safeParse(validInput());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.entityId).toBeUndefined();
    }
  });

  it("defaults payload, evidence, and tags when omitted", () => {
    const { payload: _p, evidence: _e, tags: _t, ...rest } = validInput();
    const result = nexusEventInputSchema.safeParse(rest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.payload).toEqual({});
      expect(result.data.evidence).toEqual([]);
      expect(result.data.tags).toEqual([]);
    }
  });

  it("accepts valid evidence and rejects malformed evidence", () => {
    const good = nexusEventInputSchema.safeParse({
      ...validInput(),
      evidence: [
        {
          id: "ev-1",
          type: "log",
          source: "app-logs",
          summary: "error rate spike observed",
          timestamp: "2026-07-11T09:00:00.000Z",
          reliabilityScore: 0.8
        }
      ]
    });
    expect(good.success).toBe(true);

    const bad = nexusEventInputSchema.safeParse({
      ...validInput(),
      evidence: [{ id: "ev-1", type: "log", source: "x", summary: "y", timestamp: "bad", reliabilityScore: 2 }]
    });
    expect(bad.success).toBe(false);
  });
});

describe("nexusEventSchema (full/stored shape)", () => {
  it("requires receivedAt", () => {
    const result = nexusEventSchema.safeParse(validInput());
    expect(result.success).toBe(false);
  });

  it("accepts the full shape including receivedAt", () => {
    const result = nexusEventSchema.safeParse({
      ...validInput(),
      receivedAt: "2026-07-11T09:00:01.000Z"
    });
    expect(result.success).toBe(true);
  });
});

describe("nexusEventBatchInputSchema", () => {
  it("accepts a non-empty array of valid events", () => {
    const result = nexusEventBatchInputSchema.safeParse([validInput()]);
    expect(result.success).toBe(true);
  });

  it("rejects an empty array", () => {
    const result = nexusEventBatchInputSchema.safeParse([]);
    expect(result.success).toBe(false);
  });

  it("rejects a batch exceeding the max size", () => {
    const tooMany = Array.from({ length: 101 }, () => validInput());
    const result = nexusEventBatchInputSchema.safeParse(tooMany);
    expect(result.success).toBe(false);
  });
});

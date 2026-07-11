import { describe, expect, it, beforeEach } from "vitest";
import { loadEnv, EnvironmentValidationError, __resetEnvCacheForTests } from "../env.js";

const validEnv = {
  NODE_ENV: "test",
  LOG_LEVEL: "info",
  DATABASE_URL: "postgresql://nexus:pw@localhost:5432/nexus",
  NEXUS_API_PORT: "4000",
  NEXUS_API_HOST: "0.0.0.0",
  CORS_ORIGIN: "http://localhost:5173",
  NEXUS_WORKER_POLL_INTERVAL_MS: "2000"
};

describe("loadEnv", () => {
  beforeEach(() => {
    __resetEnvCacheForTests();
  });

  it("parses a valid environment and coerces numeric fields", () => {
    const env = loadEnv(validEnv);
    expect(env.NEXUS_API_PORT).toBe(4000);
    expect(typeof env.NEXUS_API_PORT).toBe("number");
    expect(env.DATABASE_URL).toBe(validEnv.DATABASE_URL);
  });

  it("rejects a missing DATABASE_URL with a readable error", () => {
    const { DATABASE_URL: _drop, ...rest } = validEnv;
    expect(() => loadEnv(rest)).toThrow(EnvironmentValidationError);
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    expect(() => loadEnv({ ...validEnv, DATABASE_URL: "mysql://foo" })).toThrow(
      EnvironmentValidationError
    );
  });

  it("applies defaults when optional fields are absent", () => {
    const { NODE_ENV: _n, LOG_LEVEL: _l, ...rest } = validEnv;
    const env = loadEnv(rest);
    expect(env.NODE_ENV).toBe("development");
    expect(env.LOG_LEVEL).toBe("info");
  });

  it("memoizes the parsed result across calls until reset", () => {
    const first = loadEnv(validEnv);
    const second = loadEnv({ ...validEnv, NEXUS_API_PORT: "9999" });
    expect(second.NEXUS_API_PORT).toBe(first.NEXUS_API_PORT);
  });
});

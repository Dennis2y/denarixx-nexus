import pino from "pino";
import type { NexusEnv } from "@denarixx/config";

/**
 * Single structured logger factory for the API process. Every log line is
 * JSON in production (so it can be shipped to a log aggregator later) and
 * pretty-printed in development.
 */
export function createLogger(env: NexusEnv) {
  return pino({
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } }
        : undefined,
    base: { service: "nexus-api" }
  });
}

import pino from "pino";
import { loadEnv } from "@denarixx/config";

/**
 * nexus-worker is the home for background/async processing that should not
 * block the request/response cycle in nexus-api - e.g. incident
 * re-correlation sweeps and scheduled statistical anomaly checks (Phase 3/4).
 *
 * Phase 1 scope: prove the process boots cleanly under the shared env
 * contract and logs on a heartbeat interval. Real polling logic lands
 * alongside Risk Intelligence and Incident Intelligence.
 */
async function main() {
  const env = loadEnv();
  const logger = pino({
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
    base: { service: "nexus-worker" }
  });

  logger.info({ intervalMs: env.NEXUS_WORKER_POLL_INTERVAL_MS }, "nexus-worker started");

  const interval = setInterval(() => {
    logger.debug("worker heartbeat (no scheduled jobs registered yet)");
  }, env.NEXUS_WORKER_POLL_INTERVAL_MS);

  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down nexus-worker");
    clearInterval(interval);
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("fatal error during nexus-worker startup", err);
  process.exit(1);
});

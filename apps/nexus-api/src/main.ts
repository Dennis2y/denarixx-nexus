import { loadEnv } from "@denarixx/config";
import { createLogger } from "./lib/logger.js";
import { buildApp } from "./app.js";

async function main() {
  const env = loadEnv();
  const logger = createLogger(env);

  const app = await buildApp(env, logger);

  try {
    await app.listen({ port: env.NEXUS_API_PORT, host: env.NEXUS_API_HOST });
    logger.info(
      { port: env.NEXUS_API_PORT, host: env.NEXUS_API_HOST },
      "nexus-api listening"
    );
  } catch (err) {
    logger.error({ err }, "failed to start nexus-api");
    process.exit(1);
  }

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "shutting down nexus-api");
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("fatal error during nexus-api startup", err);
  process.exit(1);
});

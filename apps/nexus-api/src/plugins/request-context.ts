import { randomUUID } from "node:crypto";
import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";

declare module "fastify" {
  interface FastifyRequest {
    requestId: string;
  }
}

/**
 * Attaches a stable request ID to every inbound request, echoed back on the
 * response header and embedded in every ApiError body. This is what lets an
 * operator correlate a user-facing error with the exact structured log line
 * that produced it.
 */
export const requestContextPlugin: FastifyPluginAsync = fp(async (app) => {
  app.addHook("onRequest", async (request, reply) => {
    const incoming = request.headers["x-request-id"];
    const requestId = typeof incoming === "string" && incoming.length > 0 ? incoming : randomUUID();
    request.requestId = requestId;
    reply.header("x-request-id", requestId);
  });
});

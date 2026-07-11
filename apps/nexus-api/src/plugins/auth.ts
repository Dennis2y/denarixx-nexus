import fp from "fastify-plugin";
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import type { TenantContext } from "@denarixx/shared-types";
import type { OperationalMemory } from "@denarixx/operational-memory";

declare module "fastify" {
  interface FastifyInstance {
    memory: OperationalMemory;
    checkDatabase: () => Promise<boolean>;
  }
  interface FastifyRequest {
    tenant: TenantContext;
  }
}

const BEARER_PREFIX = "Bearer ";

/**
 * Development API-key authentication. Resolution itself lives in
 * @denarixx/operational-memory (resolveApiKey) - this plugin is only the
 * HTTP-layer seam: extract the bearer token, ask operational-memory to
 * resolve it, attach the result as `request.tenant`, or reject with 401.
 * Swapping this for real auth later means replacing this one file, not any
 * route handler.
 */
export const authPlugin: FastifyPluginAsync = fp(async (app) => {

  app.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    // Health/readiness endpoints are intentionally unauthenticated.
    if (request.url === "/health" || request.url === "/ready") return;

    const header = request.headers.authorization;
    if (!header || !header.startsWith(BEARER_PREFIX)) {
      return reply.status(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or malformed Authorization header (expected 'Bearer <api-key>')",
          requestId: request.requestId
        }
      });
    }

    const rawKey = header.slice(BEARER_PREFIX.length).trim();
    const tenant = await app.memory.resolveApiKey(rawKey);
    if (!tenant) {
      return reply.status(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid or revoked API key",
          requestId: request.requestId
        }
      });
    }

    request.tenant = tenant;
  });
});

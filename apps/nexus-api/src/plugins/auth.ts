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

// Routes that never require authentication. /api/v1/metrics is intentionally
// unauthenticated for the same reason /health and /ready are - it exposes no
// tenant data, only process-wide operational counters, and needs to be
// scrapeable by infra tooling without a NEXUS API key.
const UNAUTHENTICATED_PATHS = new Set(["/health", "/ready", "/api/v1/metrics"]);

/**
 * Development API-key authentication. Resolution itself lives in
 * @denarixx/operational-memory (resolveApiKey) - this plugin is only the
 * HTTP-layer seam: extract the bearer token, ask operational-memory to
 * resolve it, attach the result as `request.tenant`, or reject with 401.
 * Swapping this for real auth later means replacing this one file, not any
 * route handler.
 *
 * Token extraction supports two forms: the standard `Authorization: Bearer
 * <key>` header, and (fallback, only when that header is absent) an
 * `?apiKey=<key>` query parameter. The fallback exists because two of this
 * plugin's callers - the browser `EventSource` API (SSE) and the browser
 * `WebSocket` API - cannot set custom request headers at all, so the
 * header-only scheme would make /api/v1/stream and /ws/events unreachable
 * from a browser. Server-to-server and CLI clients should still prefer the
 * Authorization header; the query-param path is documented as
 * browser-compatibility support, not the primary scheme.
 */
export const authPlugin: FastifyPluginAsync = fp(async (app) => {

  app.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    // Health/readiness/metrics endpoints are intentionally unauthenticated.
    if (UNAUTHENTICATED_PATHS.has(request.url.split("?")[0]!)) return;

    const header = request.headers.authorization;
    let rawKey: string | undefined;

    if (header && header.startsWith(BEARER_PREFIX)) {
      rawKey = header.slice(BEARER_PREFIX.length).trim();
    } else {
      const queryApiKey = (request.query as Record<string, unknown> | undefined)?.apiKey;
      if (typeof queryApiKey === "string" && queryApiKey.length > 0) {
        rawKey = queryApiKey;
      }
    }

    if (!rawKey) {
      return reply.status(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or malformed Authorization header (expected 'Bearer <api-key>') or ?apiKey= query parameter",
          requestId: request.requestId
        }
      });
    }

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

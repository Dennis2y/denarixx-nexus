import fp from "fastify-plugin";
import type { FastifyError, FastifyPluginAsync } from "fastify";
import { ZodError } from "zod";
import type { ApiError } from "@denarixx/shared-types";

/**
 * Centralized error handler. No route handler should build its own error
 * envelope - every thrown error (validation, not-found, unexpected) is
 * normalized here into the ApiError shape with a requestId, so clients get a
 * single consistent contract.
 */
export const errorHandlerPlugin: FastifyPluginAsync = fp(async (app) => {
  app.setErrorHandler((error: FastifyError | ZodError, request, reply) => {
    const requestId = request.requestId;

    if (error instanceof ZodError) {
      const body: ApiError = {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request failed schema validation",
          details: error.issues,
          requestId
        }
      };
      reply.status(400).send(body);
      return;
    }

    const statusCode = error.statusCode ?? 500;
    const isServerFault = statusCode >= 500;

    if (isServerFault) {
      request.log.error({ err: error, requestId }, "unhandled error");
    } else {
      request.log.warn({ err: error, requestId }, "request error");
    }

    const body: ApiError = {
      success: false,
      error: {
        code: error.code ?? (isServerFault ? "INTERNAL_ERROR" : "REQUEST_ERROR"),
        message: isServerFault ? "An internal error occurred" : error.message,
        requestId
      }
    };
    reply.status(statusCode).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ApiError = {
      success: false,
      error: {
        code: "NOT_FOUND",
        message: `Route ${request.method} ${request.url} not found`,
        requestId: request.requestId
      }
    };
    reply.status(404).send(body);
  });
});

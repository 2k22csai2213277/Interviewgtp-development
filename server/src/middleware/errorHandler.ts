import { randomUUID } from "crypto";
import * as Sentry from "@sentry/node";
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { logger, type RequestWithId } from "../lib/logger";

export class ApiError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const asyncHandler =
  (handler: RequestHandler): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const requestId = (req as RequestWithId).requestId ?? randomUUID();
  Sentry.captureException(error);

  logger.error(
    {
      requestId,
      method: req.method,
      url: req.originalUrl,
      err: error,
      details: error instanceof ApiError ? error.details : undefined
    },
    "API error"
  );

  if (error instanceof ZodError) {
    return res.status(400).json({
      error: "Validation failed",
      issues: error.flatten(),
      requestId
    });
  }

  if (error && typeof error === "object") {
    const bodyErr = error as {
      type?: string;
      status?: number;
      statusCode?: number;
      name?: string;
      code?: string;
    };
    if (bodyErr.name === "MulterError") {
      const status = bodyErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({
        error:
          bodyErr.code === "LIMIT_FILE_SIZE" ? "Uploaded file exceeds size limit" : "Invalid file upload",
        requestId
      });
    }
    if (bodyErr.type === "entity.too.large" || bodyErr.status === 413 || bodyErr.statusCode === 413) {
      return res.status(413).json({
        error: "Request payload exceeds size limit",
        requestId
      });
    }
    if (bodyErr.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "Malformed JSON request body",
        requestId
      });
    }
  }

  const SAFE_UNAVAILABLE_MESSAGES = new Set([
    "Code execution unavailable",
    "AI evaluation provider is not configured",
    "AI evaluation service is temporarily unavailable. Please try again shortly.",
    "Authentication service temporarily unreachable"
  ]);
  const statusCode = error instanceof ApiError ? error.statusCode : 500;
  if (statusCode >= 500) {
    const publicError =
      statusCode === 503 && error instanceof ApiError && SAFE_UNAVAILABLE_MESSAGES.has(error.message)
        ? error.message
        : "Internal server error";
    return res.status(statusCode).json({
      error: publicError,
      requestId
    });
  }

  const message = error instanceof Error ? error.message : "Request failed";
  return res.status(statusCode).json({
    error: message,
    requestId
  });
};

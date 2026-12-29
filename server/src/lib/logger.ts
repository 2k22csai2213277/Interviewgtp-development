import { randomUUID } from "crypto";
import type { NextFunction, Request, Response } from "express";
import pino, { type Logger } from "pino";
import pinoHttp from "pino-http";
import { config } from "../config";

export interface RequestWithId extends Request {
  requestId?: string;
}

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (config.nodeEnv === "test" ? "silent" : "info"),
  base: { service: "interviewgpt-server", env: config.nodeEnv },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.authorization",
      "*.cookie",
      "*.password",
      "*.accessToken",
      "*.refreshToken",
      "*.token",
      "*.secret",
      "*.apiKey",
      "*.email",
      "req.body.email",
      "req.body.password"
    ],
    censor: "[REDACTED]"
  }
});

export const getRequestLogger = (req?: Request): Logger => (req as RequestWithId | undefined)?.log ?? logger;

export const requestIdMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const id = randomUUID();
  const reqWithId = req as RequestWithId;
  reqWithId.requestId = id;
  reqWithId.log = logger.child({ requestId: id });
  res.setHeader("X-Request-Id", id);
  next();
};

export const httpLogger = pinoHttp({
  logger,
  genReqId: (req) => (req as RequestWithId).requestId ?? randomUUID(),
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  }
});

import { timingSafeEqual } from "node:crypto";
import * as Sentry from "@sentry/node";
import compression from "compression";
import cors from "cors";
import express, { Router, type Request } from "express";
import helmet from "helmet";
import { config } from "./config";
import { buildOpenApiDocument, renderApiDocsHtml } from "./docs/openapi";
import { httpLogger, requestIdMiddleware } from "./lib/logger";
import { checkReadiness } from "./lib/lifecycle";
import { renderPrometheusMetrics } from "./lib/metrics";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { globalApiLimiter } from "./middleware/rateLimiter";
import authRoutes from "./routes/auth";
import questionsRoutes from "./routes/questions";
import sessionsRoutes from "./routes/sessions";
import evaluateRoutes from "./routes/evaluate";
import analyticsRoutes from "./routes/analytics";
import resumeRoutes from "./routes/resume";
import voiceRoutes from "./routes/voice";
import mockRoutes from "./routes/mock";
import codeRoutes from "./routes/code";
import stripeRoutes, { stripeWebhook } from "./routes/stripe";
import { supabase } from "./services/supabase/client";
import { verifySchemaRequirements } from "./services/supabase/schemaCheck";
import { pingRedis } from "./services/redis/cache";

const isMetricsAuthorized = (req: Request): boolean => {
  const configuredToken = config.metricsToken;
  if (configuredToken) {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) return false;
    const supplied = Buffer.from(authHeader.slice("Bearer ".length).trim(), "utf8");
    const expected = Buffer.from(configuredToken, "utf8");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }

  if (config.nodeEnv === "production") return false;
  const remoteIp = req.ip ?? req.socket.remoteAddress ?? "";
  return remoteIp === "127.0.0.1" || remoteIp === "::1" || remoteIp === "::ffff:127.0.0.1";
};

export const createApiV1Router = () => {
  const apiV1 = Router();
  const urlencoded = express.urlencoded({ extended: false, limit: "64kb" });

  apiV1.use("/auth", express.json({ limit: "32kb" }), urlencoded, authRoutes);
  apiV1.use("/questions", express.json({ limit: "32kb" }), urlencoded, questionsRoutes);
  apiV1.use("/sessions", express.json({ limit: "256kb" }), urlencoded, sessionsRoutes);
  apiV1.use("/evaluate", express.json({ limit: "32kb" }), urlencoded, evaluateRoutes);
  apiV1.use("/analytics", express.json({ limit: "32kb" }), urlencoded, analyticsRoutes);
  apiV1.use("/resume", resumeRoutes);
  apiV1.use("/voice", express.json({ limit: "64kb" }), urlencoded, voiceRoutes);
  apiV1.use("/mock", express.json({ limit: "128kb" }), urlencoded, mockRoutes);
  apiV1.use("/code", express.json({ limit: "100kb" }), urlencoded, codeRoutes);
  apiV1.use("/stripe", express.json({ limit: "64kb" }), urlencoded, stripeRoutes);
  return apiV1;
};

export const parseCorsOrigins = (raw: string): string[] =>
  raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

export const createApp = () => {
  const app = express();
  const parsedHops = Number(process.env.TRUST_PROXY_HOPS);
  const trustProxyHops = Number.isInteger(parsedHops) && parsedHops >= 0 && parsedHops <= 10 ? parsedHops : 1;
  app.set("trust proxy", trustProxyHops);

  app.use(
    helmet({
      hsts: { maxAge: 31_536_000, includeSubDomains: true, preload: true },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          styleSrc: ["'unsafe-inline'"],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"]
        }
      }
    })
  );
  app.use((_req, res, next) => {
    res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), payment=()");
    next();
  });
  app.use(
    compression({
      filter: (req, res) => {
        if (req.headers.accept?.includes("text/event-stream")) return false;
        return compression.filter(req, res);
      }
    })
  );
  const allowedOrigins = parseCorsOrigins(config.corsOrigin);
  app.use(
    cors({
      origin: allowedOrigins.length <= 1 ? (allowedOrigins[0] ?? false) : allowedOrigins,
      credentials: true,
      maxAge: 7200
    })
  );
  app.use(requestIdMiddleware);
  app.use(httpLogger);

  app.post("/api/v1/stripe/webhook", ...stripeWebhook);
  app.post("/api/stripe/webhook", ...stripeWebhook);

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "interviewgpt-server", timestamp: new Date().toISOString() });
  });

  app.get("/ready", async (_req, res) => {
    const result = await checkReadiness({
      dbCheck: async () => {
        const { error } = await supabase.from("categories").select("id").limit(1);
        return !error;
      },
      schemaCheck: () => verifySchemaRequirements(),
      redisConfigured: Boolean(config.redisUrl),
      redisCheck: pingRedis
    });
    res.status(result.ok ? 200 : 503).json({
      ...result,
      service: "interviewgpt-server",
      timestamp: new Date().toISOString()
    });
  });

  app.get("/metrics", async (req, res) => {
    if (!isMetricsAuthorized(req)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const queueDepthByStatus: Record<string, number> = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0
    };

    try {
      const statuses = ["pending", "processing", "completed", "failed"] as const;
      const counts = await Promise.all(
        statuses.map(async (status) => {
          const { count } = await supabase
            .from("jobs")
            .select("id", { count: "exact", head: true })
            .eq("status", status);
          return [status, count ?? 0] as const;
        })
      );
      for (const [status, count] of counts) {
        queueDepthByStatus[status] = count;
      }
    } catch {
      // Expose zeroed queue counters when DB metrics query is unavailable.
    }

    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(renderPrometheusMetrics({ queueDepthByStatus }));
  });

  const apiDocsGuard = (_req: Request, res: express.Response, next: express.NextFunction) => {
    if (config.nodeEnv === "production" && !config.enableApiDocs) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  };

  app.get("/api/docs/openapi.json", apiDocsGuard, (_req, res) => {
    res.json(buildOpenApiDocument());
  });

  app.get("/api/docs", apiDocsGuard, (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(renderApiDocsHtml());
  });

  const v1Router = createApiV1Router();
  app.use("/api/v1", globalApiLimiter, v1Router);
  app.use("/api", globalApiLimiter, v1Router);

  if (config.sentryDsn) {
    Sentry.setupExpressErrorHandler(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

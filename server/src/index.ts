import * as Sentry from "@sentry/node";
import { createApp } from "./app";
import { config, validateConfig } from "./config";
import { createGracefulShutdown } from "./lib/lifecycle";
import { logger } from "./lib/logger";
import { warmAuthJwks } from "./middleware/authMiddleware";
import { warmQuestionCaches } from "./routes/questions";
import { closeRedis } from "./services/redis/cache";
import { assertStripeBillingConfig } from "./routes/stripe";
import { assertRequiredSchema } from "./services/supabase/schemaCheck";

validateConfig(process.env, { role: "api" });

if (config.sentryDsn) {
  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.nodeEnv,
    tracesSampleRate: 0.1
  });
}

assertStripeBillingConfig();

const app = createApp();
let server: ReturnType<typeof app.listen> | undefined;

const shutdown = createGracefulShutdown({
  get server() {
    return server;
  },
  closeRedis,
  flushSentry: (timeoutMs) => Sentry.flush(timeoutMs),
  timeoutMs: 10_000
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

const shutdownOnFatalError = (type: string, err: unknown) => {
  logger.fatal({ err, type }, "Fatal process error encountered; shutting down");
  Sentry.captureException(err);
  void Sentry.flush(2000).finally(() => {
    process.exit(1);
  });
};

process.on("unhandledRejection", (reason) => {
  shutdownOnFatalError("unhandledRejection", reason);
});

process.on("uncaughtException", (error) => {
  shutdownOnFatalError("uncaughtException", error);
});

void (async () => {
  await assertRequiredSchema();
  server = app.listen(config.port, () => {
    logger.info({ port: config.port }, "InterviewGPT API listening");
    warmAuthJwks();
    warmQuestionCaches();
  });
})().catch((error) => {
  shutdownOnFatalError("startupSchemaCheck", error);
});

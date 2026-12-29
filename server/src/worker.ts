import * as Sentry from "@sentry/node";
import { config, validateConfig } from "./config";
import { createGracefulShutdown } from "./lib/lifecycle";
import { logger } from "./lib/logger";
import {
  startAnnualQuestionRefreshScheduler,
  stopAnnualQuestionRefreshScheduler
} from "./jobs/annualQuestionRefresh";
import { startSessionQueueWorkerLoop } from "./jobs/queue";
import { startSpacedRepetitionScheduler, stopSpacedRepetitionScheduler } from "./jobs/spacedRepetition";
import { startAiLogRetentionScheduler, stopAiLogRetentionScheduler } from "./jobs/aiLogRetention";
import { closeRedis } from "./services/redis/cache";
import { assertRequiredSchema } from "./services/supabase/schemaCheck";

validateConfig(process.env, { role: "worker" });

if (config.sentryDsn) {
  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.nodeEnv,
    tracesSampleRate: 0.1
  });
}

const shutdown = createGracefulShutdown({
  stopBackground: () => {
    stopSpacedRepetitionScheduler();
    stopAnnualQuestionRefreshScheduler();
    stopAiLogRetentionScheduler();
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

void (async () => {
  await assertRequiredSchema();
  startSessionQueueWorkerLoop();
  startSpacedRepetitionScheduler();
  startAnnualQuestionRefreshScheduler();
  startAiLogRetentionScheduler();
  logger.info("InterviewGPT background worker started");
})().catch((err) => {
  logger.fatal({ err }, "Worker startup failed");
  Sentry.captureException(err);
  void Sentry.flush(2000).finally(() => {
    process.exit(1);
  });
});

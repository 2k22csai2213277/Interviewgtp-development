import type http from "node:http";
import { logger } from "./logger";

export type ProbeStatus = "ok" | "degraded" | "error" | "not_configured";

export interface ReadinessResult {
  ok: boolean;
  checks: {
    database: "ok" | "error";
    schema?: "ok" | "error";
    redis: ProbeStatus;
  };
  missing?: string[];
}

export const checkReadiness = async (deps: {
  dbCheck: () => Promise<boolean>;
  schemaCheck?: () => Promise<{ ok: boolean; missing: string[] }>;
  redisConfigured: boolean;
  redisCheck: () => Promise<boolean>;
}): Promise<ReadinessResult> => {
  const dbOk = await deps.dbCheck().catch(() => false);
  const schemaRes =
    dbOk && deps.schemaCheck
      ? await deps.schemaCheck().catch(() => ({ ok: false, missing: ["schema:check_failed"] }))
      : null;

  const redisStatus: ProbeStatus = deps.redisConfigured
    ? (await deps.redisCheck().catch(() => false))
      ? "ok"
      : "degraded"
    : "not_configured";

  const ok = dbOk && (schemaRes ? schemaRes.ok : true);
  return {
    ok,
    checks: {
      database: dbOk ? "ok" : "error",
      ...(schemaRes ? { schema: schemaRes.ok ? "ok" : "error" } : {}),
      redis: redisStatus
    },
    ...(schemaRes && !schemaRes.ok ? { missing: schemaRes.missing } : {})
  };
};

export const createGracefulShutdown = (opts: {
  server?: Pick<http.Server, "close">;
  stopBackground?: () => void;
  closeRedis: () => Promise<void>;
  closeDb?: () => Promise<void>;
  flushSentry: (timeoutMs?: number) => Promise<boolean>;
  timeoutMs?: number;
  onExit?: (code: number) => void;
}) => {
  let shuttingDown = false;
  const hardTimeoutMs = opts.timeoutMs ?? 10_000;
  const exit = opts.onExit ?? ((code: number) => process.exit(code));

  return async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info({ signal }, "Graceful shutdown initiated");

    const timer = setTimeout(() => {
      logger.error({ signal, timeoutMs: hardTimeoutMs }, "Graceful shutdown timed out; forcing exit");
      exit(1);
    }, hardTimeoutMs);
    timer.unref?.();

    try {
      opts.stopBackground?.();

      if (opts.server) {
        await new Promise<void>((resolve, reject) => {
          opts.server!.close((err) => (err ? reject(err) : resolve()));
        });
      }

      await Promise.allSettled([opts.closeRedis(), opts.closeDb ? opts.closeDb() : Promise.resolve()]);
      await opts.flushSentry(2000).catch(() => false);
      clearTimeout(timer);
      logger.info({ signal }, "Graceful shutdown complete");
      exit(0);
    } catch (error) {
      clearTimeout(timer);
      logger.error({ err: error, signal }, "Error during graceful shutdown");
      exit(1);
    }
  };
};

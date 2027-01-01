import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import http from "node:http";

const mockSupabaseFrom = vi.fn();
const mockSupabaseRpc = vi.fn().mockResolvedValue({
  data: {
    tables: [
      "profiles",
      "categories",
      "questions",
      "sessions",
      "session_questions",
      "evaluations",
      "user_skills",
      "resumes",
      "stripe_events",
      "jobs",
      "mock_messages",
      "notifications",
      "worker_locks",
      "usage_counters"
    ],
    views: ["questions_public"],
    columns: [
      { table_name: "profiles", column_name: "timezone" },
      { table_name: "profiles", column_name: "billing_past_due" },
      { table_name: "profiles", column_name: "last_stripe_event_at" },
      { table_name: "profiles", column_name: "deletion_requested_at" },
      { table_name: "profiles", column_name: "spaced_repetition_reminders_enabled" },
      { table_name: "profiles", column_name: "spaced_repetition_last_notified_at" },
      { table_name: "profiles", column_name: "leaderboard_opt_in" },
      { table_name: "profiles", column_name: "leaderboard_display_name" },
      { table_name: "questions", column_name: "edition_year" },
      { table_name: "questions", column_name: "owner_user_id" },
      { table_name: "questions", column_name: "is_resume_question" },
      { table_name: "questions", column_name: "session_id" },
      { table_name: "stripe_events", column_name: "status" },
      { table_name: "usage_counters", column_name: "tokens_used" }
    ],
    functions: [
      "create_session_with_questions",
      "claim_next_job",
      "record_user_activity_streak",
      "upsert_user_skill_atomic",
      "try_acquire_worker_lease",
      "release_worker_lease",
      "consume_usage_quota",
      "refund_usage_quota",
      "record_user_token_usage",
      "guard_profile_sensitive_columns",
      "inspect_schema_requirements"
    ]
  },
  error: null
});
const mockPingRedis = vi.fn().mockResolvedValue(true);

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mockSupabaseFrom(...args),
    rpc: (...args: unknown[]) => mockSupabaseRpc(...args)
  }
}));

vi.mock("../src/services/redis/cache", () => ({
  redis: null,
  isRedisAvailable: () => false,
  pingRedis: () => mockPingRedis(),
  closeRedis: vi.fn().mockResolvedValue(undefined),
  cache: {
    getJson: vi.fn().mockResolvedValue(null),
    setJson: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    clearPrefix: vi.fn()
  }
}));

describe("Task 4.5: Health, Readiness & Graceful Shutdown", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exposes /health liveness and /ready readiness returning 200 when DB is healthy and 503 when DB is down", async () => {
    const { createApp } = await import("../src/app");
    const app = createApp();
    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      expect(healthRes.status).toBe(200);
      const healthJson = (await healthRes.json()) as { ok: boolean };
      expect(healthJson.ok).toBe(true);

      mockSupabaseFrom.mockReturnValueOnce({
        select: () => ({
          limit: () => Promise.resolve({ data: [{ id: "cat-1" }], error: null })
        })
      });

      const readyOk = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(readyOk.status).toBe(200);
      const readyOkJson = (await readyOk.json()) as {
        ok: boolean;
        checks: { database: string; redis: string };
      };
      expect(readyOkJson.ok).toBe(true);
      expect(readyOkJson.checks.database).toBe("ok");

      mockSupabaseFrom.mockReturnValueOnce({
        select: () => ({
          limit: () => Promise.resolve({ data: null, error: { message: "connection refused" } })
        })
      });

      const readyFail = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(readyFail.status).toBe(503);
      const readyFailJson = (await readyFail.json()) as { ok: boolean; checks: { database: string } };
      expect(readyFailJson.ok).toBe(false);
      expect(readyFailJson.checks.database).toBe("error");

      mockSupabaseFrom.mockReturnValueOnce({
        select: () => ({
          limit: () => Promise.resolve({ data: [{ id: "cat-1" }], error: null })
        })
      });
      mockPingRedis.mockResolvedValueOnce(false);
      const { config } = await import("../src/config");
      const prevRedisUrl = config.redisUrl;
      config.redisUrl = "redis://127.0.0.1:6379";
      try {
        const readyRedisDegraded = await fetch(`http://127.0.0.1:${port}/ready`);
        expect(readyRedisDegraded.status).toBe(200);
        const readyRedisJson = (await readyRedisDegraded.json()) as {
          ok: boolean;
          checks: { database: string; redis: string };
        };
        expect(readyRedisJson.ok).toBe(true);
        expect(readyRedisJson.checks.database).toBe("ok");
        expect(readyRedisJson.checks.redis).toBe("degraded");
      } finally {
        config.redisUrl = prevRedisUrl;
      }

      const repoRoot = path.resolve(__dirname, "..", "..");
      for (const file of ["render.yaml", "render.staging.yaml"]) {
        const yaml = fs.readFileSync(path.join(repoRoot, file), "utf8");
        expect(yaml).toMatch(/healthCheckPath:\s*\/health\b/);
        expect(yaml).not.toMatch(/healthCheckPath:\s*\/ready\b/);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("drains HTTP connections, closes Redis, flushes Sentry, and enforces hard shutdown timeout", async () => {
    const { createGracefulShutdown } = await import("../src/lib/lifecycle");

    const closeRedis = vi.fn().mockResolvedValue(undefined);
    const flushSentry = vi.fn().mockResolvedValue(true);
    const onExit = vi.fn();

    const mockServer = {
      close: vi.fn((cb: (err?: Error) => void) => cb())
    } as unknown as http.Server;

    const shutdown = createGracefulShutdown({
      server: mockServer,
      closeRedis,
      flushSentry,
      timeoutMs: 100,
      onExit
    });

    await shutdown("SIGTERM");

    expect(mockServer.close).toHaveBeenCalledTimes(1);
    expect(closeRedis).toHaveBeenCalledTimes(1);
    expect(flushSentry).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(0);

    const onExitTimeout = vi.fn();
    const hangingServer = {
      close: vi.fn(() => {
        // intentionally never invokes callback
      })
    } as unknown as http.Server;

    const hangingShutdown = createGracefulShutdown({
      server: hangingServer,
      closeRedis: vi.fn().mockResolvedValue(undefined),
      flushSentry: vi.fn().mockResolvedValue(true),
      timeoutMs: 40,
      onExit: onExitTimeout
    });

    void hangingShutdown("SIGTERM");
    await new Promise((r) => setTimeout(r, 90));
    expect(onExitTimeout).toHaveBeenCalledWith(1);
  });
});

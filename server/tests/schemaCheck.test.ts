import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpcResult: {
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
    } as Record<string, unknown> | null,
    error: null as { message: string; code?: string } | null
  }
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        limit: () => Promise.resolve({ data: [{ id: "cat-1" }], error: null }),
        then: (resolve: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(resolve)
      })
    }),
    rpc: vi.fn(async (fn: string) => {
      if (fn === "inspect_schema_requirements") {
        return state.rpcResult;
      }
      return { data: null, error: null };
    })
  }
}));

vi.mock("../src/services/redis/cache", () => ({
  redis: null,
  isRedisAvailable: () => false,
  pingRedis: vi.fn().mockResolvedValue(true),
  closeRedis: vi.fn().mockResolvedValue(undefined),
  cache: {
    getJson: vi.fn().mockResolvedValue(null),
    setJson: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    clearPrefix: vi.fn()
  }
}));

describe("B7 Supabase CLI config, startup schema self-check, and /ready verification", () => {
  it("provides supabase/config.toml, 018_schema_self_check.sql, and supabase db push docs", () => {
    const rootDir = path.resolve(__dirname, "../..");
    const configPath = path.join(rootDir, "supabase/config.toml");
    expect(fs.existsSync(configPath), "Missing supabase/config.toml").toBe(true);
    const toml = fs.readFileSync(configPath, "utf8");
    expect(toml).toMatch(/\[db\.migrations\]/);

    const mig018Path = path.join(rootDir, "supabase/migrations/018_schema_self_check.sql");
    expect(fs.existsSync(mig018Path), "Missing 018_schema_self_check.sql").toBe(true);
    const sql = fs.readFileSync(mig018Path, "utf8");
    expect(sql).toMatch(/inspect_schema_requirements/i);
    expect(sql).toMatch(/information_schema\./i);
    expect(sql).toMatch(/pg_proc/i);

    const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
    expect(readme).toMatch(/supabase db push/i);
  });

  it("reports missing tables/columns/RPCs without secrets and fails /ready + startup self-check when drifted", async () => {
    const { verifySchemaRequirements, assertRequiredSchema } =
      await import("../src/services/supabase/schemaCheck");

    const okResult = await verifySchemaRequirements();
    expect(okResult.ok).toBe(true);
    expect(okResult.missing).toEqual([]);
    await expect(assertRequiredSchema()).resolves.toBeUndefined();

    // Simulate schema drift: missing jobs table, deletion_requested_at column, and refund_usage_quota RPC
    state.rpcResult = {
      data: {
        tables: ["profiles", "categories", "questions"],
        views: [],
        columns: [{ table_name: "profiles", column_name: "timezone" }],
        functions: ["inspect_schema_requirements"]
      },
      error: null
    };

    const drifted = await verifySchemaRequirements();
    expect(drifted.ok).toBe(false);
    expect(drifted.missing).toContain("table:jobs");
    expect(drifted.missing).toContain("view:questions_public");
    expect(drifted.missing).toContain("column:profiles.deletion_requested_at");
    expect(drifted.missing).toContain("rpc:refund_usage_quota");

    await expect(assertRequiredSchema()).rejects.toThrow(/table:jobs/);

    const { createApp } = await import("../src/app");
    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const readyDrifted = await fetch(`http://127.0.0.1:${port}/ready`);
      expect(readyDrifted.status).toBe(503);
      const body = (await readyDrifted.json()) as {
        ok: boolean;
        checks: { schema?: string; database: string };
      };
      expect(body.ok).toBe(false);
      expect(body.checks.schema).toBe("error");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("detects missing migration 019 leaderboard privacy columns specifically", async () => {
    const { verifySchemaRequirements, assertRequiredSchema } =
      await import("../src/services/supabase/schemaCheck");

    state.rpcResult = {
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
    };

    const result = await verifySchemaRequirements();
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual([
      "column:profiles.leaderboard_opt_in",
      "column:profiles.leaderboard_display_name"
    ]);
    await expect(assertRequiredSchema()).rejects.toThrow(/profiles\.leaderboard_opt_in/);
    await expect(assertRequiredSchema()).rejects.toThrow(/profiles\.leaderboard_display_name/);
  });
});

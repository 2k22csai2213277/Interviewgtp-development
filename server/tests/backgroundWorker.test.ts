import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_OPTED_IN = "11111111-1111-4111-8111-111111111111";
const USER_OPTED_OUT = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  insertedNotifications: [] as Array<Record<string, unknown>>,
  emailsSent: [] as Array<{ to: string; subject: string }>,
  updatedProfiles: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  refreshCalls: 0,
  redisStore: new Map<string, string>()
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: vi.fn(async (msg: { to: string; subject: string }) => {
        state.emailsSent.push({ to: msg.to, subject: msg.subject });
        return { data: { id: "email_sr_1" }, error: null };
      })
    };
  }
}));

vi.mock("../src/services/supabase/questionRefresh", () => ({
  ensureAnnualQuestionBank: vi.fn(async () => {
    state.refreshCalls += 1;
    return { year: 2026, insertedCount: 0 };
  })
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let pendingInsert: unknown = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    const eqVal = (col: string) => filters.find(([c]) => c === col)?.[1];

    const exec = async () => {
      if (table === "user_skills") {
        return {
          data: [
            { user_id: USER_OPTED_IN, topic: "dsa", mastery_score: 52, next_review_at: "2026-05-01T00:00:00Z" },
            { user_id: USER_OPTED_OUT, topic: "sql", mastery_score: 45, next_review_at: "2026-05-01T00:00:00Z" }
          ],
          error: null
        };
      }
      if (table === "profiles") {
        if (pendingUpdate) {
          state.updatedProfiles.push({ id: String(eqVal("id") ?? ""), patch: pendingUpdate });
          return { data: { id: eqVal("id"), ...pendingUpdate }, error: null };
        }
        return {
          data: [
            {
              id: USER_OPTED_IN,
              email: "optin@example.com",
              full_name: "Ada",
              spaced_repetition_reminders_enabled: true,
              spaced_repetition_last_notified_at: null
            },
            {
              id: USER_OPTED_OUT,
              email: "optout@example.com",
              full_name: "Bob",
              spaced_repetition_reminders_enabled: false,
              spaced_repetition_last_notified_at: null
            }
          ],
          error: null
        };
      }
      if (table === "notifications" && pendingInsert) {
        const rows = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
        state.insertedNotifications.push(...rows);
        return { data: rows, error: null };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (payload: unknown) => {
        pendingInsert = payload;
        return chain;
      },
      update: (payload: Record<string, unknown>) => {
        pendingUpdate = payload;
        return chain;
      },
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      in: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        const key = String(args.p_lock_key ?? "");
        if (fn === "try_acquire_worker_lease") {
          if (state.redisStore.has(key)) return { data: false, error: null };
          state.redisStore.set(key, String(args.p_holder_id ?? ""));
          return { data: true, error: null };
        }
        if (fn === "release_worker_lease") {
          if (state.redisStore.get(key) === args.p_holder_id) {
            state.redisStore.delete(key);
          }
          return { data: true, error: null };
        }
        return { data: null, error: null };
      })
    },
    createSupabaseAuthClient: () => ({})
  };
});

describe("Task 2.6 background worker, distributed locking & spaced repetition", () => {
  beforeEach(() => {
    state.insertedNotifications = [];
    state.emailsSent = [];
    state.updatedProfiles = [];
    state.refreshCalls = 0;
    state.redisStore.clear();
  });

  it("separates schedulers out of index.ts into worker.ts and configures render.yaml worker service", () => {
    const indexSrc = fs.readFileSync(path.resolve(__dirname, "../src/index.ts"), "utf8");
    expect(indexSrc).not.toMatch(/startSpacedRepetitionScheduler/);
    expect(indexSrc).not.toMatch(/startAnnualQuestionRefreshScheduler/);

    const workerPath = path.resolve(__dirname, "../src/worker.ts");
    expect(fs.existsSync(workerPath)).toBe(true);
    const workerSrc = fs.readFileSync(workerPath, "utf8");
    expect(workerSrc).toMatch(/startSpacedRepetitionScheduler/);
    expect(workerSrc).toMatch(/startAnnualQuestionRefreshScheduler/);
    expect(workerSrc).toMatch(/startSessionQueueWorkerLoop/);

    const renderYaml = fs.readFileSync(path.resolve(__dirname, "../../render.yaml"), "utf8");
    expect(renderYaml).toMatch(/-\s*type:\s*worker/);
    expect(renderYaml).toMatch(/npm run worker/);

    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/008_spaced_repetition_and_locks.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
  });

  it("acquires and releases distributed locks so competing worker instances do not duplicate work", async () => {
    const { withDistributedLock } = await import("../src/jobs/distributedLock");
    let runs = 0;

    // Pre-hold lock by another worker
    state.redisStore.set("annual-refresh-2026", "other-worker");
    const skipped = await withDistributedLock("annual-refresh-2026", 10_000, async () => {
      runs += 1;
    });
    expect(skipped.acquired).toBe(false);
    expect(runs).toBe(0);

    // Clear lock -> acquires cleanly and releases afterwards
    state.redisStore.delete("annual-refresh-2026");
    const acquired = await withDistributedLock("annual-refresh-2026", 10_000, async () => {
      runs += 1;
      return "done";
    });
    expect(acquired.acquired).toBe(true);
    expect(acquired.result).toBe("done");
    expect(runs).toBe(1);
    expect(state.redisStore.has("annual-refresh-2026")).toBe(false);
  });

  it("sends spaced repetition notifications/emails only to opted-in users and avoids annual refresh on boot", async () => {
    const { startAnnualQuestionRefreshScheduler } = await import("../src/jobs/annualQuestionRefresh");
    startAnnualQuestionRefreshScheduler();
    expect(state.refreshCalls).toBe(0);

    const { config } = await import("../src/config");
    const prevKey = config.resendApiKey;
    const prevEmailEnabled = config.emailEnabled;
    config.resendApiKey = "re_test_key";
    try {
      const { runSpacedRepetitionSweep } = await import("../src/jobs/spacedRepetition");

      // When EMAIL_ENABLED=false, in-app notification still fires but zero Resend calls are made.
      config.emailEnabled = false;
      await runSpacedRepetitionSweep();
      expect(state.insertedNotifications).toHaveLength(1);
      expect(state.insertedNotifications[0]?.user_id).toBe(USER_OPTED_IN);
      expect(state.emailsSent).toHaveLength(0);

      // Reset and verify EMAIL_ENABLED=true permits sending to opted-in users.
      state.insertedNotifications = [];
      state.updatedProfiles = [];
      config.emailEnabled = true;
      await runSpacedRepetitionSweep();

      expect(state.insertedNotifications).toHaveLength(1);
      expect(state.insertedNotifications[0]?.user_id).toBe(USER_OPTED_IN);
      expect(state.emailsSent).toHaveLength(1);
      expect(state.emailsSent[0]?.to).toBe("optin@example.com");
      expect(state.updatedProfiles.some((u) => u.id === USER_OPTED_IN)).toBe(true);
      expect(state.updatedProfiles.some((u) => u.id === USER_OPTED_OUT)).toBe(false);
    } finally {
      config.resendApiKey = prevKey;
      config.emailEnabled = prevEmailEnabled;
    }
  });
});

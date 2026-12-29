import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const db = vi.hoisted(() => ({
  directWrites: [] as string[],
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  skillState: { mastery_score: 60, attempts: 2, correct_streak: 1, ease_factor: 2.5 },
  profileState: { streak_days: 3, last_active_date: "2026-05-20", timezone: "Asia/Kolkata" }
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: () => {
        db.directWrites.push(`${table}.insert`);
        return chain;
      },
      update: () => {
        db.directWrites.push(`${table}.update`);
        return chain;
      },
      upsert: () => {
        db.directWrites.push(`${table}.upsert`);
        return chain;
      },
      eq: () => chain,
      maybeSingle: async () => ({
        data: table === "profiles" ? db.profileState : db.skillState,
        error: null
      }),
      single: async () => ({
        data: table === "profiles" ? db.profileState : db.skillState,
        error: null
      })
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        db.rpcCalls.push({ fn, args });
        if (fn === "upsert_user_skill_atomic") {
          const score = Number(args.p_score);
          db.skillState = {
            mastery_score: Number((db.skillState.mastery_score * 0.7 + score * 0.3).toFixed(2)),
            attempts: db.skillState.attempts + 1,
            correct_streak: score >= 80 ? db.skillState.correct_streak + 1 : 0,
            ease_factor: db.skillState.ease_factor
          };
          return { data: { user_id: USER_ID, topic: args.p_topic, ...db.skillState }, error: null };
        }
        if (fn === "record_user_activity_streak") {
          return { data: { streak_days: 4, last_active_date: "2026-05-21" }, error: null };
        }
        return { data: null, error: null };
      })
    },
    createSupabaseAuthClient: () => ({})
  };
});

import { computeStreakUpdate, updateSkillAfterEvaluation } from "../src/services/ai/evaluator";

describe("Task 2.5 timezone streaks & atomic SQL skill updates", () => {
  beforeEach(() => {
    db.directWrites = [];
    db.rpcCalls = [];
    db.skillState = { mastery_score: 60, attempts: 2, correct_streak: 1, ease_factor: 2.5 };
    db.profileState = { streak_days: 3, last_active_date: "2026-05-20", timezone: "Asia/Kolkata" };
  });

  it("includes 007_atomic_streaks_skills.sql with profile timezone column and atomic RPCs", () => {
    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/007_atomic_streaks_skills.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS\s+timezone/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.record_user_activity_streak/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.upsert_user_skill_atomic/i);
    expect(sql).toMatch(/ON CONFLICT\s*\(\s*user_id\s*,\s*topic\s*\)\s*DO UPDATE/i);
  });

  it("computes today/yesterday across midnight in Asia/Kolkata and America/Los_Angeles", () => {
    // 2026-05-20T18:29:00Z = 2026-05-20 23:59:00 IST
    expect(
      computeStreakUpdate({
        currentStreak: 2,
        lastActiveDate: "2026-05-20",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-05-20T18:29:00.000Z")
      } as never)
    ).toEqual({
      streak_days: 2,
      last_active_date: "2026-05-20"
    });

    // 2 minutes later: 2026-05-20T18:31:00Z = 2026-05-21 00:01:00 IST (still May 20 in UTC!)
    expect(
      computeStreakUpdate({
        currentStreak: 2,
        lastActiveDate: "2026-05-20",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-05-20T18:31:00.000Z")
      } as never)
    ).toEqual({
      streak_days: 3,
      last_active_date: "2026-05-21"
    });

    // 2026-05-21T06:59:00Z = 2026-05-20 23:59:00 PDT in Los Angeles
    expect(
      computeStreakUpdate({
        currentStreak: 4,
        lastActiveDate: "2026-05-20",
        timeZone: "America/Los_Angeles",
        now: new Date("2026-05-21T06:59:00.000Z")
      } as never)
    ).toEqual({
      streak_days: 4,
      last_active_date: "2026-05-20"
    });

    // 2 minutes later: 2026-05-21T07:01:00Z = 2026-05-21 00:01:00 PDT
    expect(
      computeStreakUpdate({
        currentStreak: 4,
        lastActiveDate: "2026-05-20",
        timeZone: "America/Los_Angeles",
        now: new Date("2026-05-21T07:01:00.000Z")
      } as never)
    ).toEqual({
      streak_days: 5,
      last_active_date: "2026-05-21"
    });
  });

  it("uses atomic Postgres RPC for concurrent skill updates with zero Node read-modify-write", async () => {
    await Promise.all([
      updateSkillAfterEvaluation({ userId: USER_ID, question: { tags: ["dsa"] }, score: 85 }),
      updateSkillAfterEvaluation({ userId: USER_ID, question: { tags: ["dsa"] }, score: 90 }),
      updateSkillAfterEvaluation({ userId: USER_ID, question: { tags: ["dsa"] }, score: 95 })
    ]);

    expect(db.directWrites).toEqual([]);
    expect(db.rpcCalls.filter((c) => c.fn === "upsert_user_skill_atomic")).toHaveLength(3);
    expect(db.skillState.attempts).toBe(5);
  });
});

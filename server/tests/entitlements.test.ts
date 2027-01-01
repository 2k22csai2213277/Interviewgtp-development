import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const QUESTION_PREMIUM = "22222222-2222-4222-8222-222222222222";
const SQ_ID = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({
  plan: "free" as "free" | "pro" | "enterprise",
  timezone: "UTC",
  usage: new Map<string, number>(),
  resumeCount: 0
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: USER_ID,
      email: "user@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: {
        id: USER_ID,
        email: "user@example.com",
        plan: state.plan,
        timezone: state.timezone
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!,
  invalidateAuthCache: vi.fn()
}));

vi.mock("../src/services/ai/evaluator", () => ({
  evaluateSessionQuestion: vi.fn(async () => ({
    id: "eval-1",
    score: 80,
    status: "completed"
  }))
}));

vi.mock("../src/services/ai/mockInterviewer", () => ({
  computeMockPhase: () => "intro" as const,
  computeRemainingSeconds: () => 1800,
  buildMockTurn: vi.fn(async () => ({
    feedback: "Good baseline answer with concrete structure.",
    next_question: {
      title: "Architecture Question",
      body: "Explain how you would scale a webhook ingestion pipeline.",
      expected_answer: "Decouple ingress from workers using idempotent queues and backoff.",
      hint: "Think about burst handling.",
      tags: ["system-design"],
      difficulty: "medium" as const
    }
  }))
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let pendingInsert: unknown = null;
    const eqVal = (col: string) => filters.find(([c]) => c === col)?.[1];

    const exec = async () => {
      if (table === "questions") {
        const id = eqVal("id");
        if (id === QUESTION_PREMIUM) {
          return {
            data: {
              id: QUESTION_PREMIUM,
              title: "Premium System Design",
              body: "Design multi-region active-active billing.",
              expected_answer: "Secret pro answer",
              model_answer_summary: "Secret summary",
              is_premium: true,
              is_published: true,
              difficulty: "hard",
              hint: "Premium hint",
              tags: ["system-design"]
            },
            error: null
          };
        }
        return {
          data: [
            {
              id: QUESTION_PREMIUM,
              title: "Premium System Design",
              body: "Design multi-region active-active billing.",
              expected_answer: "Secret pro answer",
              model_answer_summary: "Secret summary",
              hint: "Premium hint",
              is_premium: true,
              is_published: true
            }
          ],
          error: null,
          count: 1
        };
      }
      if (table === "session_questions") {
        if (pendingInsert) {
          const arr = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          return { data: arr.map((r, i) => ({ id: SQ_ID, order_index: i + 1, ...r })), error: null };
        }
        if (filters.some(([c]) => c === "id")) {
          return {
            data: {
              id: SQ_ID,
              session_id: "sess-1",
              sessions: { user_id: USER_ID },
              questions: { id: QUESTION_PREMIUM, title: "Q", expected_answer: "E", rubric: {}, tags: ["dsa"] }
            },
            error: null
          };
        }
        return { data: [], error: null };
      }
      if (table === "evaluations") {
        return { data: null, error: null };
      }
      if (table === "profiles") {
        return {
          data: {
            id: USER_ID,
            email: "user@example.com",
            plan: state.plan,
            timezone: state.timezone
          },
          error: null
        };
      }
      if (table === "resumes") {
        return { data: [], error: null, count: state.resumeCount };
      }
      if (table === "usage_counters") {
        const rows = Array.from(state.usage.entries()).map(([k, count]) => {
          const [metric, period_key] = k.split(":");
          return { metric, period_key, count };
        });
        return { data: rows, error: null };
      }
      if (table === "sessions") {
        return {
          data: {
            id: "44444444-4444-4444-8444-444444444444",
            user_id: USER_ID,
            mode: "mock",
            status: "active",
            started_at: new Date().toISOString(),
            metadata: {}
          },
          error: null
        };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      or: () => chain,
      insert: (payload: unknown) => {
        pendingInsert = payload;
        return chain;
      },
      update: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      overlaps: () => chain,
      contains: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      single: async () => exec(),
      maybeSingle: async () => exec(),
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      storage: { from: () => ({ upload: async () => ({ error: null }) }) },
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        if (fn === "consume_usage_quota") {
          const key = `${args.p_metric}:${args.p_period_key}`;
          const current = state.usage.get(key) ?? 0;
          const limit = Number(args.p_limit);
          if (current >= limit) {
            return { data: [{ allowed: false, current_count: current }], error: null };
          }
          state.usage.set(key, current + 1);
          return { data: [{ allowed: true, current_count: current + 1 }], error: null };
        }
        return { data: null, error: null };
      })
    },
    createSupabaseAuthClient: () => ({})
  };
});

import authRoutes from "../src/routes/auth";
import evaluateRoutes from "../src/routes/evaluate";
import mockRoutes from "../src/routes/mock";
import questionsRoutes from "../src/routes/questions";
import resumeRoutes from "../src/routes/resume";
import sessionRoutes from "../src/routes/sessions";

const createApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use("/api/evaluate", evaluateRoutes);
  app.use("/api/mock", mockRoutes);
  app.use("/api/questions", questionsRoutes);
  app.use("/api/resume", resumeRoutes);
  app.use("/api/sessions", sessionRoutes);
  app.use(errorHandler);
  return app;
};

describe("Task 2.8 plan entitlements & usage quotas", () => {
  beforeEach(() => {
    state.plan = "free";
    state.timezone = "UTC";
    state.usage.clear();
    state.resumeCount = 0;
  });

  it("defines 009_entitlements_usage_counters.sql and entitlements service", async () => {
    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/009_entitlements_usage_counters.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS\s+public\.usage_counters/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.consume_usage_quota/i);

    const mod = await import("../src/services/entitlements");
    expect(mod.PLAN_ENTITLEMENTS.free.evaluationsPerDay).toBe(5);
    expect(mod.PLAN_ENTITLEMENTS.free.mocksPerMonth).toBe(1);
    expect(mod.PLAN_ENTITLEMENTS.free.maxResumes).toBe(1);
    expect(mod.PLAN_ENTITLEMENTS.pro.evaluationsPerDay).toBe(200);
  });

  it("enforces free limits across evaluate, mock, session/questions premium, and resumes, allows pro bypass, and reverts on downgrade", async () => {
    const server = createApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      // 1. Evaluations limit: Free = 5/day
      for (let i = 0; i < 5; i += 1) {
        const res = await fetch(`${baseUrl}/api/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: SQ_ID })
        });
        expect(res.status).toBe(200);
      }
      const evalBlocked = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(evalBlocked.status).toBe(402);

      // 2. Mock limit: Free = 1/month
      const firstMock = await fetch(`${baseUrl}/api/mock/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "Backend Engineer" })
      });
      expect(firstMock.status).toBe(201);
      const secondMock = await fetch(`${baseUrl}/api/mock/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "Backend Engineer" })
      });
      expect(secondMock.status).toBe(402);

      // 3. Premium question denied on Free -> 402, and premium list entries scrub body/hint for Free while Pro gets full content
      const freeListRes = await fetch(`${baseUrl}/api/questions`);
      expect(freeListRes.status).toBe(200);
      const freeListBody = (await freeListRes.json()) as {
        questions: Array<{ id: string; body?: string; hint?: string | null; is_premium?: boolean }>;
      };
      const lockedPrem = freeListBody.questions.find((q) => q.id === QUESTION_PREMIUM);
      expect(lockedPrem).toBeDefined();
      expect(lockedPrem?.body).not.toContain("Design multi-region active-active billing.");
      expect(lockedPrem?.hint).toBeUndefined();

      const freeDetailRes = await fetch(`${baseUrl}/api/questions/${QUESTION_PREMIUM}`);
      expect(freeDetailRes.status).toBe(402);

      const premSessionRes = await fetch(`${baseUrl}/api/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "practice", questionId: QUESTION_PREMIUM })
      });
      expect(premSessionRes.status).toBe(402);

      // 4. Resume upload limit: Free = 1
      state.resumeCount = 1;
      const form = new FormData();
      form.append("resume", new Blob(["%PDF-1.4\nhello"], { type: "application/pdf" }), "cv.pdf");
      form.append("aiConsent", "true");
      const resumeBlocked = await fetch(`${baseUrl}/api/resume/upload`, { method: "POST", body: form });
      expect(resumeBlocked.status).toBe(402);

      // 5. GET /api/auth/me exposes usage breakdown
      const meFree = await fetch(`${baseUrl}/api/auth/me`).then((r) => r.json());
      expect(meFree.usage.evaluationsToday).toBe(5);
      expect(meFree.usage.evaluationsLimit).toBe(5);
      expect(meFree.usage.mocksThisMonth).toBe(1);
      expect(meFree.usage.mocksLimit).toBe(1);
      expect(meFree.usage.resumesCount).toBe(1);
      expect(meFree.usage.resumesLimit).toBe(1);

      // 6. Pro user bypasses all Free caps
      state.plan = "pro";
      const proEval = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(proEval.status).toBe(200);

      const proMock = await fetch(`${baseUrl}/api/mock/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "Backend Engineer" })
      });
      expect(proMock.status).toBe(201);

      const proPremiumQuestion = await fetch(`${baseUrl}/api/questions/${QUESTION_PREMIUM}`);
      expect(proPremiumQuestion.status).toBe(200);

      // 7. Downgrade reverts limits immediately
      state.plan = "free";
      const postDowngradeEval = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(postDowngradeEval.status).toBe(402);
    } finally {
      server.close();
    }
  });

  it("B3: keys quotas on UTC so changing timezone mid-day does not reset limits, and rate-limits timezone changes", async () => {
    const { dailyPeriodKey, monthlyPeriodKey } = await import("../src/services/entitlements");
    // 2026-06-15T19:00:00Z is already 2026-06-16 in Pacific/Kiritimati (+14), still 2026-06-15 in UTC
    const lateUtc = new Date("2026-06-15T19:00:00.000Z");
    expect(dailyPeriodKey("Pacific/Kiritimati", lateUtc)).toBe("2026-06-15");
    expect(monthlyPeriodKey("Pacific/Kiritimati", new Date("2026-05-31T20:00:00.000Z"))).toBe("2026-05");

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(lateUtc);

    const server = createApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      for (let i = 0; i < 5; i += 1) {
        const res = await fetch(`${baseUrl}/api/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: SQ_ID })
        });
        expect(res.status).toBe(200);
      }

      const firstBlocked = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(firstBlocked.status).toBe(402);

      // Flip profile timezone across midnight boundary -> quota must remain exhausted
      state.timezone = "Pacific/Kiritimati";
      const stillBlocked = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(stillBlocked.status).toBe(402);

      // Non-timezone update does not consume timezone limiter
      const namePatch = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Ada Lovelace" })
      });
      expect(namePatch.status).toBe(200);

      // Up to 3 distinct timezone changes per day allowed; 4th returns 429
      for (const tz of ["America/Los_Angeles", "Europe/London", "Asia/Kolkata"]) {
        const res = await fetch(`${baseUrl}/api/auth/me`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ timezone: tz })
        });
        expect(res.status).toBe(200);
        state.timezone = tz;
      }

      const fourthTz = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: "Asia/Tokyo" })
      });
      expect(fourthTz.status).toBe(429);
    } finally {
      vi.useRealTimers();
      server.close();
    }
  });
});

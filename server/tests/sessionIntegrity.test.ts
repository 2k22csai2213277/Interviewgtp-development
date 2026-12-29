import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const QUESTION_IN_SESSION = "33333333-3333-4333-8333-333333333333";
const FOREIGN_QUESTION = "44444444-4444-4444-8444-444444444444";
const SQ_ID = "55555555-5555-4555-8555-555555555555";

const state = vi.hoisted(() => ({
  sessionStatus: "active" as "active" | "completed" | "abandoned",
  startedAt: new Date(Date.now() - 120_000).toISOString(),
  completedAt: null as string | null,
  overallScore: null as number | null,
  metadata: {} as Record<string, unknown>,
  attachedQuestions: ["33333333-3333-4333-8333-333333333333"],
  jobs: [] as Array<Record<string, unknown>>,
  scorecardCalls: 0,
  emailCalls: 0,
  lastSavedSq: null as Record<string, unknown> | null,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: USER_ID,
      email: "candidate@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: {
        id: USER_ID,
        email: "candidate@example.com",
        plan: "pro",
        mock_report_emails_enabled: true
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/ai/mockScorecard", () => ({
  generateMockScorecard: vi.fn(async () => {
    state.scorecardCalls += 1;
    return {
      verdict: "Hire",
      overallSummary: "Solid explanation",
      redFlags: []
    };
  })
}));

vi.mock("../src/services/email/mockReportEmail", () => ({
  sendMockInterviewReportEmail: vi.fn(async () => {
    state.emailCalls += 1;
    return { status: "sent" as const, id: "email_1" };
  })
}));

vi.mock("../src/services/supabase/questions", () => ({
  getQuestionById: vi.fn(async (id: string) => ({
    data: { id, title: "Two Sum", body: "Find two numbers", is_published: true },
    error: null
  }))
}));

vi.mock("../src/services/supabase/topicQuestions", () => ({
  resolveTopic: () => null,
  loadTopicQuestions: vi.fn(async () => [{ id: QUESTION_IN_SESSION }]),
  loadResumeQuestions: vi.fn(async () => [{ id: QUESTION_IN_SESSION }])
}));

vi.mock("../src/services/supabase/sessions", () => ({
  getSessionForUser: vi.fn(async () => ({
    data: {
      id: SESSION_ID,
      user_id: USER_ID,
      mode: "mock",
      status: state.sessionStatus,
      started_at: state.startedAt,
      completed_at: state.completedAt,
      overall_score: state.overallScore,
      metadata: state.metadata
    },
    error: null
  })),
  getSessionWithDetails: vi.fn(async () => ({
    data: {
      id: SESSION_ID,
      user_id: USER_ID,
      mode: "mock",
      status: state.sessionStatus,
      started_at: state.startedAt,
      completed_at: state.completedAt,
      overall_score: state.overallScore,
      metadata: state.metadata,
      session_questions: [{ id: SQ_ID, question_id: QUESTION_IN_SESSION, evaluations: [{ score: 85 }] }]
    },
    error: null
  }))
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let pendingInsert: Record<string, unknown> | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    let isUpsert = false;

    const getFilter = (col: string) => filters.find(([c]) => c === col)?.[1];

    const exec = async () => {
      if (table === "sessions") {
        if (pendingUpdate) {
          if (getFilter("status") === "active" && state.sessionStatus !== "active") {
            return { data: null, error: { code: "PGRST116" } };
          }
          if (pendingUpdate.status) state.sessionStatus = pendingUpdate.status as "active" | "completed";
          if ("completed_at" in pendingUpdate) state.completedAt = pendingUpdate.completed_at as string | null;
          if ("overall_score" in pendingUpdate) state.overallScore = pendingUpdate.overall_score as number | null;
          if (pendingUpdate.metadata) state.metadata = pendingUpdate.metadata as Record<string, unknown>;
        }
        return {
          data: {
            id: SESSION_ID,
            user_id: USER_ID,
            mode: "mock",
            status: state.sessionStatus,
            started_at: state.startedAt,
            completed_at: state.completedAt,
            overall_score: state.overallScore,
            metadata: state.metadata
          },
          error: null
        };
      }

      if (table === "session_questions") {
        if (pendingInsert) {
          state.lastSavedSq = pendingInsert;
          return { data: { id: "new-sq", ...pendingInsert }, error: null };
        }
        if (pendingUpdate) {
          state.lastSavedSq = { id: SQ_ID, order_index: 2, ...pendingUpdate };
          return { data: state.lastSavedSq, error: null };
        }
        const qId = getFilter("question_id") as string | undefined;
        if (qId) {
          if (!state.attachedQuestions.includes(qId)) {
            return { data: null, error: null };
          }
          return {
            data: { id: SQ_ID, session_id: SESSION_ID, question_id: qId, order_index: 2 },
            error: null
          };
        }
        return { data: [{ id: SQ_ID }], error: null };
      }

      if (table === "evaluations") {
        return { data: [{ score: 85 }], error: null };
      }

      if (table === "jobs") {
        if (pendingInsert) {
          const rows = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          const inserted: Array<Record<string, unknown>> = [];
          for (const row of rows) {
            if (isUpsert && state.jobs.some((j) => j.idempotency_key === row.idempotency_key)) {
              continue;
            }
            const record = { id: `job_${state.jobs.length + 1}`, attempts: 0, max_attempts: 5, ...row };
            state.jobs.push(record);
            inserted.push(record);
          }
          return { data: inserted, error: null };
        }
        if (pendingUpdate) {
          const targetId = getFilter("id");
          const target = state.jobs.find((j) => j.id === targetId);
          if (target) Object.assign(target, pendingUpdate);
          return { data: target ?? null, error: null };
        }
        return { data: state.jobs, error: null };
      }

      return { data: null, error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (payload: Record<string, unknown>) => {
        pendingInsert = payload;
        return chain;
      },
      upsert: (payload: Record<string, unknown>) => {
        pendingInsert = payload;
        isUpsert = true;
        return chain;
      },
      update: (payload: Record<string, unknown>) => {
        pendingUpdate = payload;
        return chain;
      },
      delete: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      single: async () => exec(),
      maybeSingle: async () => exec(),
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        state.rpcCalls.push({ fn, args });
        if (fn === "create_session_with_questions") {
          return {
            data: {
              session: { id: SESSION_ID, user_id: USER_ID, mode: args.p_mode, status: "active" },
              session_questions: [{ id: SQ_ID, session_id: SESSION_ID, question_id: QUESTION_IN_SESSION, order_index: 1 }]
            },
            error: null
          };
        }
        if (fn === "claim_next_job") {
          const next = state.jobs.find((j) => j.queue === args.p_queue && j.status === "pending");
          if (!next) return { data: null, error: null };
          next.status = "processing";
          next.attempts = Number(next.attempts ?? 0) + 1;
          return { data: [next], error: null };
        }
        return { data: null, error: null };
      })
    },
    createSupabaseAuthClient: () => ({})
  };
});

import sessionRoutes from "../src/routes/sessions";

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/sessions", sessionRoutes);
  app.use(errorHandler);
  return app;
};

describe("Task 2.2 session integrity", () => {
  beforeEach(() => {
    state.sessionStatus = "active";
    state.startedAt = new Date(Date.now() - 120_000).toISOString();
    state.completedAt = null;
    state.overallScore = null;
    state.metadata = {};
    state.attachedQuestions = [QUESTION_IN_SESSION];
    state.jobs = [];
    state.scorecardCalls = 0;
    state.emailCalls = 0;
    state.lastSavedSq = null;
    state.rpcCalls = [];
  });

  it("includes atomic session creation RPC and durable jobs migration", () => {
    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/005_session_integrity.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION\s+public\.create_session_with_questions/i);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS\s+public\.jobs/i);
  });

  it("uses atomic RPC when creating a session", async () => {
    const server = createTestApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const res = await fetch(`${baseUrl}/api/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "practice", questionId: QUESTION_IN_SESSION })
      });
      expect(res.status).toBe(201);
      expect(state.rpcCalls.some((c) => c.fn === "create_session_with_questions")).toBe(true);
    } finally {
      server.close();
    }
  });

  it("rejects foreign question IDs, oversized answers, completed sessions, and clamps metrics", async () => {
    const server = createTestApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      // Foreign question not attached to session -> 404
      const foreignRes = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: FOREIGN_QUESTION, userAnswer: "hello" })
      });
      expect(foreignRes.status).toBe(404);

      // Oversized answer (> 20k chars) -> 400
      const oversizedRes = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: QUESTION_IN_SESSION, userAnswer: "a".repeat(20_001) })
      });
      expect(oversizedRes.status).toBe(400);

      // Valid question clamps timeSpent and hintsUsed server-side and preserves order_index
      const clampRes = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: QUESTION_IN_SESSION,
          userAnswer: "Use a hash map",
          timeSpent: 99999,
          hintsUsed: 42
        })
      });
      expect(clampRes.status).toBe(200);
      expect(Number(state.lastSavedSq?.time_spent_secs)).toBeLessThanOrEqual(14400);
      expect(Number(state.lastSavedSq?.hints_used)).toBeLessThanOrEqual(10);
      expect(state.lastSavedSq?.order_index).toBe(2);

      // Completed session rejects new answers
      state.sessionStatus = "completed";
      const closedRes = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: QUESTION_IN_SESSION, userAnswer: "late edit" })
      });
      expect(closedRes.status).toBe(409);
    } finally {
      server.close();
    }
  });

  it("double-complete is idempotent and runs scorecard + email at most once via background job", async () => {
    const { processPendingSessionJobs } = await import("../src/jobs/queue");
    const server = createTestApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const first = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/complete`, { method: "PATCH" });
      expect(first.status).toBe(200);
      const firstBody = await first.json();
      expect(firstBody.scorecardStatus).toBe("queued");

      const second = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/complete`, { method: "PATCH" });
      expect(second.status).toBe(200);

      await processPendingSessionJobs();

      expect(state.jobs.length).toBe(1);
      expect(state.scorecardCalls).toBe(1);
      expect(state.emailCalls).toBe(1);

      const statusRes = await fetch(`${baseUrl}/api/sessions/${SESSION_ID}/status`);
      expect(statusRes.status).toBe(200);
      const statusBody = await statusRes.json();
      expect(statusBody.scorecardStatus).toBe("completed");
    } finally {
      server.close();
    }
  });
});

import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const mockState = vi.hoisted(() => ({
  claimedJob: null as Record<string, unknown> | null,
  jobsUpdated: [] as Array<Record<string, unknown>>,
  jobsUpserted: [] as Array<Record<string, unknown>>,
  sessionUpdated: [] as Array<Record<string, unknown>>,
  failJobUpdate: false,
  generateScorecardThrows: false,
  sessionRow: {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "user-a4-1",
    mode: "mock",
    status: "completed",
    metadata: { scorecardStatus: "failed", scorecardError: "Scorecard unavailable. Retry." },
    session_questions: []
  } as Record<string, unknown> | null
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: "user-a4-1",
      email: "a4@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: {
        id: "user-a4-1",
        email: "a4@example.com",
        plan: "pro",
        mock_report_emails_enabled: false
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/ai/mockScorecard", () => ({
  generateMockScorecard: vi.fn(async () => {
    if (mockState.generateScorecardThrows) {
      throw new Error("Simulated AI scorecard failure");
    }
    return {
      verdict: "Hire",
      modelUsed: "gemini-test",
      overallSummary: "Solid",
      redFlags: [],
      strengths: ["Clear"],
      improvements: ["Depth"],
      questionComparisons: []
    };
  })
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async (fn: string) => {
      if (fn === "claim_next_job") {
        const job = mockState.claimedJob;
        mockState.claimedJob = null;
        return { data: job ? [job] : [], error: null };
      }
      return { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      if (table === "jobs") {
        return {
          upsert: (payload: Record<string, unknown>) => {
            mockState.jobsUpserted.push(payload);
            return {
              select: async () => ({ data: [{ id: "job-upserted-1" }], error: null })
            };
          },
          update: (payload: Record<string, unknown>) => ({
            eq: async () => {
              mockState.jobsUpdated.push(payload);
              if (mockState.failJobUpdate) {
                return { error: { message: "jobs update DB failure" } };
              }
              return { error: null };
            }
          })
        };
      }
      if (table === "sessions") {
        return {
          select: () => ({
            eq: (_c1: string, id: string) => ({
              eq: (_c2: string, uid: string) => ({
                single: async () => {
                  if (!mockState.sessionRow || mockState.sessionRow.id !== id || mockState.sessionRow.user_id !== uid) {
                    return { data: null, error: { code: "PGRST116" } };
                  }
                  return { data: { ...mockState.sessionRow }, error: null };
                }
              })
            })
          }),
          update: (payload: Record<string, unknown>) => {
            mockState.sessionUpdated.push(payload);
            if (mockState.sessionRow) {
              mockState.sessionRow = { ...mockState.sessionRow, ...payload };
            }
            const chain = {
              eq: () => chain,
              select: () => ({
                maybeSingle: async () => ({ data: mockState.sessionRow, error: null }),
                single: async () => ({ data: mockState.sessionRow, error: null })
              }),
              then: (resolve: (v: { error: null }) => void) => Promise.resolve({ error: null }).then(resolve)
            };
            return chain;
          }
        };
      }
      return {};
    })
  }
}));

vi.mock("../src/services/supabase/sessions", () => ({
  getSessionWithDetails: vi.fn(async (id: string, uid: string) => {
    if (!mockState.sessionRow || mockState.sessionRow.id !== id || mockState.sessionRow.user_id !== uid) {
      return { data: null, error: { code: "PGRST116" } };
    }
    return { data: { ...mockState.sessionRow }, error: null };
  })
}));

describe("A4: Stuck job reclamation, exponential backoff, failed scorecard state, and retry endpoint", () => {
  beforeEach(() => {
    mockState.claimedJob = null;
    mockState.jobsUpdated = [];
    mockState.jobsUpserted = [];
    mockState.sessionUpdated = [];
    mockState.failJobUpdate = false;
    mockState.generateScorecardThrows = false;
    mockState.sessionRow = {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "user-a4-1",
      mode: "mock",
      status: "completed",
      metadata: { scorecardStatus: "failed", scorecardError: "Scorecard unavailable. Retry." },
      session_questions: []
    };
  });

  it("computes bounded exponential backoff with jitter", async () => {
    const mod = (await import("../src/jobs/queue")) as Record<string, unknown>;
    expect(typeof mod.computeJobBackoffMs).toBe("function");
    const compute = mod.computeJobBackoffMs as (attempts: number, rng?: () => number) => number;

    expect(compute(1, () => 0)).toBe(30_000);
    expect(compute(2, () => 0)).toBe(60_000);
    expect(compute(3, () => 0)).toBe(120_000);
    expect(compute(5, () => 0)).toBe(300_000); // capped at 5 minutes
    expect(compute(1, () => 0.5)).toBe(32_500);
  });

  it("marks session scorecardStatus='failed' when job exhausts max_attempts and throws if job status write fails", async () => {
    const { processPendingSessionJobs } = await import("../src/jobs/queue");

    mockState.generateScorecardThrows = true;
    mockState.claimedJob = {
      id: "job-exhausted-1",
      queue: "sessions",
      job_type: "mock_completion",
      idempotency_key: "mock-completion:11111111-1111-4111-8111-111111111111",
      payload: {
        sessionId: "11111111-1111-4111-8111-111111111111",
        userId: "user-a4-1",
        email: "a4@example.com",
        sendReportEmail: false,
        emailIdempotencyKey: "mock-report:11111111-1111-4111-8111-111111111111"
      },
      attempts: 5,
      max_attempts: 5
    };

    await processPendingSessionJobs(1);
    expect(mockState.jobsUpdated.some((j) => j.status === "failed")).toBe(true);
    const meta = mockState.sessionRow?.metadata as Record<string, unknown>;
    expect(meta.scorecardStatus).toBe("failed");
    expect(typeof meta.scorecardError).toBe("string");

    // DB update failure on jobs table must throw rather than silently swallowing error
    mockState.failJobUpdate = true;
    mockState.generateScorecardThrows = false;
    mockState.claimedJob = {
      id: "job-write-fail-1",
      queue: "sessions",
      job_type: "mock_completion",
      idempotency_key: "mock-completion:11111111-1111-4111-8111-111111111111",
      payload: {
        sessionId: "11111111-1111-4111-8111-111111111111",
        userId: "user-a4-1",
        email: "a4@example.com",
        sendReportEmail: false,
        emailIdempotencyKey: "mock-report:11111111-1111-4111-8111-111111111111"
      },
      attempts: 1,
      max_attempts: 5
    };
    await expect(processPendingSessionJobs(1)).rejects.toThrow();
  });

  it("exposes owner-only idempotent POST /api/v1/sessions/:id/scorecard/retry", async () => {
    const sessionsRoutes = (await import("../src/routes/sessions")).default;
    const app = express();
    app.use(express.json());
    app.use("/api/v1/sessions", sessionsRoutes);
    app.use(errorHandler);

    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const retryRes = await fetch(
        `http://127.0.0.1:${port}/api/v1/sessions/11111111-1111-4111-8111-111111111111/scorecard/retry`,
        { method: "POST" }
      );
      expect(retryRes.status).toBe(202);
      const retryBody = (await retryRes.json()) as { scorecardStatus?: string };
      expect(retryBody.scorecardStatus).toBe("queued");
      expect(mockState.jobsUpserted.length).toBe(1);

      // Foreign session rejected with 404
      const foreignRes = await fetch(
        `http://127.0.0.1:${port}/api/v1/sessions/99999999-9999-4999-8999-999999999999/scorecard/retry`,
        { method: "POST" }
      );
      expect(foreignRes.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

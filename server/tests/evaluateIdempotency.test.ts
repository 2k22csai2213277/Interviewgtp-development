import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SQ_ID = "55555555-5555-4555-8555-555555555555";

const state = vi.hoisted(() => ({
  completedEval: null as Record<string, unknown> | null,
  quotaConsumeCalls: 0,
  aiEvaluateCalls: 0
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
        plan: "free"
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/repositories/evaluationRepository", () => ({
  findOwnedSessionQuestionForEvaluation: vi.fn(async () => ({
    data: { id: SQ_ID, session_id: "sess-1", sessions: { user_id: USER_ID } },
    error: null
  })),
  findCompletedEvaluationForSessionQuestion: vi.fn(async () => ({
    data: state.completedEval,
    error: null
  }))
}));

vi.mock("../src/services/entitlements", () => ({
  consumeEvaluationQuota: vi.fn(async () => {
    state.quotaConsumeCalls += 1;
    return { allowed: true, used: state.quotaConsumeCalls, limit: 5 };
  })
}));

vi.mock("../src/services/ai/evaluator", () => ({
  evaluateSessionQuestion: vi.fn(async () => {
    state.aiEvaluateCalls += 1;
    await new Promise((r) => setTimeout(r, 25));
    const evalRow = {
      id: "eval-1",
      session_question_id: SQ_ID,
      user_id: USER_ID,
      score: 78,
      status: "completed",
      rubric_breakdown: { clarity: 15 },
      strengths: ["Clear structure"],
      gaps: [],
      suggestions: ["Add complexity proof"],
      model_used: "gemini-2.5-flash"
    };
    state.completedEval = evalRow;
    return evalRow;
  })
}));

import evaluateRoutes from "../src/routes/evaluate";

const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/evaluate", evaluateRoutes);
  app.use(errorHandler);
  return app;
};

describe("Task 1.4/3.4 evaluateController idempotency & single-flight protection", () => {
  beforeEach(() => {
    state.completedEval = null;
    state.quotaConsumeCalls = 0;
    state.aiEvaluateCalls = 0;
  });

  it("charges quota and calls AI evaluator only once for concurrent and repeated evaluations", async () => {
    const server = createTestApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const [first, second] = await Promise.all([
        fetch(`${baseUrl}/api/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: SQ_ID })
        }),
        fetch(`${baseUrl}/api/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: SQ_ID })
        })
      ]);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(state.quotaConsumeCalls).toBe(1);
      expect(state.aiEvaluateCalls).toBe(1);

      // Subsequent sequential call returns the cached completed evaluation without charging quota
      const third = await fetch(`${baseUrl}/api/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: SQ_ID })
      });
      expect(third.status).toBe(200);
      const thirdBody = (await third.json()) as { evaluation: { id: string; score: number } };
      expect(thirdBody.evaluation.id).toBe("eval-1");
      expect(thirdBody.evaluation.score).toBe(78);
      expect(state.quotaConsumeCalls).toBe(1);
      expect(state.aiEvaluateCalls).toBe(1);
    } finally {
      server.close();
    }
  });
});

import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const mocks = vi.hoisted(() => ({
  plan: "free" as "free" | "pro",
  ensureAnnualQuestionBank: vi.fn(),
  clearPrefix: vi.fn()
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: "11111111-1111-4111-8111-111111111111",
      email: "user@example.com",
      accessToken: "token",
      authMetadata: {},
      profile: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "user@example.com",
        plan: mocks.plan
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/supabase/questionRefresh", () => ({
  ensureAnnualQuestionBank: mocks.ensureAnnualQuestionBank,
  getEditionStatus: vi.fn(async () => ({ currentYear: 2026, tag: "edition-2026", count: 14, targetCount: 14 }))
}));

vi.mock("../src/services/redis/cache", () => ({
  cache: {
    getJson: vi.fn(async () => null),
    setJson: vi.fn(async () => undefined),
    clearPrefix: mocks.clearPrefix
  }
}));

import questionsRouter from "../src/routes/questions";

const invokePost = async (app: express.Express, path: string) => {
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind test server");
  }
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: "POST"
    });
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status, body };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

describe("POST /questions/refresh-edition lockdown", () => {
  const app = express();
  app.use("/api/questions", questionsRouter);
  app.use("/api/v1/questions", questionsRouter);
  app.use(errorHandler);

  beforeEach(() => {
    mocks.plan = "free";
    vi.clearAllMocks();
  });

  it("blocks free users with 403 and never invokes question bank refresh or cache clear", async () => {
    const result = await invokePost(app, "/api/questions/refresh-edition");
    expect(result.status).toBe(403);
    expect(String(result.body.error ?? "")).toMatch(/disabled/i);
    expect(mocks.ensureAnnualQuestionBank).not.toHaveBeenCalled();
    expect(mocks.clearPrefix).not.toHaveBeenCalled();
  });

  it("blocks pro users on /api/v1 as well because no admin role exists", async () => {
    mocks.plan = "pro";
    const result = await invokePost(app, "/api/v1/questions/refresh-edition");
    expect(result.status).toBe(403);
    expect(mocks.ensureAnnualQuestionBank).not.toHaveBeenCalled();
    expect(mocks.clearPrefix).not.toHaveBeenCalled();
  });
});

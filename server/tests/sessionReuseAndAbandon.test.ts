import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ACTIVE_A = "33333333-3333-4333-8333-333333333333";
const COMPLETED_A = "44444444-4444-4444-8444-444444444444";

interface MockSessionRow {
  id: string;
  user_id: string;
  mode: string;
  status: string;
  company_filter: string | null;
  metadata: Record<string, unknown>;
  started_at: string;
}

const state = vi.hoisted(() => ({
  currentUserId: "11111111-1111-4111-8111-111111111111",
  deleteCalled: false,
  sessions: [] as MockSessionRow[]
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: state.currentUserId,
      email: "user@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: { id: state.currentUserId, email: "user@example.com", plan: "free" } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let updatePatch: Record<string, unknown> | null = null;
    let isDelete = false;

    const matchRows = () =>
      table === "sessions"
        ? state.sessions.filter((row) =>
            filters.every(([col, val]) => (row as unknown as Record<string, unknown>)[col] === val)
          )
        : [];

    const execute = async () => {
      if (isDelete) {
        state.deleteCalled = true;
        return { data: null, error: new Error("delete should never be called") };
      }
      const matched = matchRows();
      if (updatePatch) {
        const updated = matched.map((row) => {
          Object.assign(row, updatePatch);
          return { ...row };
        });
        return { data: updated[0] ?? null, error: null };
      }
      return { data: matched, error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      update: (patch: Record<string, unknown>) => {
        updatePatch = patch;
        return chain;
      },
      delete: () => {
        isDelete = true;
        return chain;
      },
      single: async () => {
        const res = await execute();
        const row = Array.isArray(res.data) ? res.data[0] : res.data;
        if (!row) return { data: null, error: { code: "PGRST116" } };
        return { data: row, error: null };
      },
      maybeSingle: async () => {
        const res = await execute();
        const row = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: row ?? null, error: null };
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        execute().then(resolve, reject)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table)
    }
  };
});

import sessionsRouter from "../src/routes/sessions";

const callApi = async (
  app: express.Express,
  method: string,
  path: string,
  bodyPayload?: Record<string, unknown>
) => {
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind test server");
  }
  try {
    const res = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: bodyPayload ? { "Content-Type": "application/json" } : undefined,
      body: bodyPayload ? JSON.stringify(bodyPayload) : undefined
    });
    const body = (await res.json()) as Record<string, unknown>;
    return { status: res.status, body };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

describe("Phase 3: Session active-match reuse & safe abandon", () => {
  const app = express();
  app.use(express.json());
  app.use("/api/sessions", sessionsRouter);
  app.use(errorHandler);

  beforeEach(() => {
    state.currentUserId = USER_A;
    state.deleteCalled = false;
    state.sessions = [
      {
        id: ACTIVE_A,
        user_id: USER_A,
        mode: "practice",
        status: "active",
        company_filter: "Google",
        metadata: { topicFilter: "python", topicLabel: "Python" },
        started_at: "2026-12-20T00:00:00.000Z"
      },
      {
        id: COMPLETED_A,
        user_id: USER_A,
        mode: "practice",
        status: "completed",
        company_filter: "Google",
        metadata: { topicFilter: "python", topicLabel: "Python" },
        started_at: "2026-12-18T00:00:00.000Z"
      }
    ];
  });

  it("matches an active session only when mode, topic, and company all match", async () => {
    const exact = await callApi(
      app,
      "GET",
      "/api/sessions/active-match?mode=practice&topicFilter=python&companyFilter=Google"
    );
    expect(exact.status).toBe(200);
    expect((exact.body.session as { id: string }).id).toBe(ACTIVE_A);

    const diffTopic = await callApi(
      app,
      "GET",
      "/api/sessions/active-match?mode=practice&topicFilter=java&companyFilter=Google"
    );
    expect(diffTopic.body.session).toBeNull();

    const diffCompany = await callApi(
      app,
      "GET",
      "/api/sessions/active-match?mode=practice&topicFilter=python&companyFilter=Stripe"
    );
    expect(diffCompany.body.session).toBeNull();

    const diffMode = await callApi(
      app,
      "GET",
      "/api/sessions/active-match?mode=code&topicFilter=python&companyFilter=Google"
    );
    expect(diffMode.body.session).toBeNull();
  });

  it("blocks abandoning another user's session with 404", async () => {
    state.currentUserId = USER_B;
    const res = await callApi(app, "PATCH", `/api/sessions/${ACTIVE_A}/abandon`);
    expect(res.status).toBe(404);
    expect(state.sessions[0].status).toBe("active");
    expect(state.deleteCalled).toBe(false);
  });

  it("refuses to discard a completed session (409) and never deletes rows", async () => {
    const res = await callApi(app, "PATCH", `/api/sessions/${COMPLETED_A}/abandon`);
    expect(res.status).toBe(409);
    expect(state.sessions[1].status).toBe("completed");
    expect(state.deleteCalled).toBe(false);
  });

  it("marks an owned active session abandoned without deleting it and is idempotent", async () => {
    const first = await callApi(app, "PATCH", `/api/sessions/${ACTIVE_A}/abandon`);
    expect(first.status).toBe(200);
    expect((first.body.session as { status: string }).status).toBe("abandoned");
    expect(state.sessions[0].status).toBe("abandoned");
    expect(state.deleteCalled).toBe(false);

    const second = await callApi(app, "PATCH", `/api/sessions/${ACTIVE_A}/abandon`);
    expect(second.status).toBe(200);
    expect((second.body.session as { status: string }).status).toBe("abandoned");
  });

  it("rejects new answers and completion on an abandoned session (409)", async () => {
    const abandoned = await callApi(app, "PATCH", `/api/sessions/${ACTIVE_A}/abandon`);
    expect(abandoned.status).toBe(200);

    const answerRes = await callApi(app, "POST", `/api/sessions/${ACTIVE_A}/answer`, {
      questionId: "55555555-5555-4555-8555-555555555555",
      userAnswer: "Late answer from old tab"
    });
    expect(answerRes.status).toBe(409);
    expect(String(answerRes.body.error ?? "")).toMatch(/discarded/i);

    const completeRes = await callApi(app, "PATCH", `/api/sessions/${ACTIVE_A}/complete`);
    expect(completeRes.status).toBe(409);
    expect(String(completeRes.body.error ?? "")).toMatch(/discarded/i);
    expect(state.sessions[0].status).toBe("abandoned");
  });

  it("never reuses a session built from a different resume", async () => {
    const RESUME_1 = "66666666-6666-4666-8666-666666666666";
    const RESUME_2 = "77777777-7777-4777-8777-777777777777";
    state.sessions.push({
      id: "88888888-8888-4888-8888-888888888888",
      user_id: USER_A,
      mode: "practice",
      status: "active",
      company_filter: null,
      metadata: { topicFilter: null, resumeId: RESUME_1 },
      started_at: "2026-12-21T00:00:00.000Z"
    });

    const otherResume = await callApi(
      app,
      "GET",
      `/api/sessions/active-match?mode=practice&resumeId=${RESUME_2}`
    );
    expect(otherResume.body.session).toBeNull();

    const noResume = await callApi(app, "GET", "/api/sessions/active-match?mode=practice");
    expect(noResume.body.session).toBeNull();

    const sameResume = await callApi(
      app,
      "GET",
      `/api/sessions/active-match?mode=practice&resumeId=${RESUME_1}`
    );
    expect((sameResume.body.session as { id: string }).id).toBe(
      "88888888-8888-4888-8888-888888888888"
    );
  });
});

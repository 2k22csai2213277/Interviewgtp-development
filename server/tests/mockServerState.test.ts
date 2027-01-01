import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const SESSION_A = "33333333-3333-4333-8333-333333333333";
const RESUME_A = "44444444-4444-4444-8444-444444444444";
const SQ_1 = "55555555-5555-4555-8555-555555555555";
const Q_1 = "66666666-6666-4666-8666-666666666666";

const state = vi.hoisted(() => ({
  questionCount: 1,
  categoryId: null as string | null,
  currentUserId: "11111111-1111-4111-8111-111111111111",
  insertedQuestions: [] as Array<Record<string, unknown>>,
  mockMessages: [] as Array<Record<string, unknown>>,
  buildMockTurnCalls: [] as Array<Record<string, unknown>>,
  sessionMetadata: {
    role: "Backend Engineer",
    duration: 30,
    strictness: "standard",
    phase: "deep_dive",
    source: "resume",
    resumeId: "44444444-4444-4444-8444-444444444444",
    transcript: [{ role: "assistant", content: "Explain your distributed lock design." }]
  } as Record<string, unknown>
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: state.currentUserId,
      email: "user@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: { id: state.currentUserId, email: "user@example.com", plan: "pro" } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/ai/evaluator", () => ({
  evaluateSessionQuestion: vi.fn(async () => ({
    score: 72,
    strengths: "Good structure",
    gaps: "Mention fencing tokens",
    suggestions: ["Add fencing tokens"]
  }))
}));

vi.mock("../src/services/ai/mockInterviewer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/services/ai/mockInterviewer")>()),
  buildMockTurn: vi.fn(async (input: Record<string, unknown>) => {
    state.buildMockTurnCalls.push(input);
    return {
      assistant_reply: "Follow up on fencing tokens",
      next_question: {
        title: "Fencing tokens for alice@secret.io (+1 555-019-2834)",
        body: "Discuss lock safety without leaking https://linkedin.com/in/alice-dev",
        expected_answer: "Use monotonically increasing fencing tokens.",
        hint: "Think about zombie GC pauses.",
        tags: ["distributed-systems"],
        difficulty: "hard" as const
      }
    };
  })
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let pendingInsert: Record<string, unknown> | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    const hasEq = (col: string, val: unknown) => filters.some(([c, v]) => c === col && v === val);

    const exec = async () => {
      if (table === "sessions") {
        if (pendingInsert) {
          state.sessionMetadata = pendingInsert.metadata as Record<string, unknown>;
          state.questionCount = Number(pendingInsert.question_count);
          state.categoryId = pendingInsert.category_id as string | null;
          return {
            data: {
              id: SESSION_A,
              user_id: state.currentUserId,
              mode: "mock",
              category_id: state.categoryId,
              question_count: state.questionCount,
              status: "active",
              started_at: new Date().toISOString(),
              difficulty_filter: pendingInsert.difficulty_filter ?? "hard",
              company_filter: pendingInsert.company_filter ?? "Stripe",
              metadata: pendingInsert.metadata ?? state.sessionMetadata
            },
            error: null
          };
        }
        if (pendingUpdate && hasEq("user_id", USER_A)) {
          if (pendingUpdate.question_count !== undefined)
            state.questionCount = Number(pendingUpdate.question_count);
          if (pendingUpdate.metadata) {
            state.sessionMetadata = pendingUpdate.metadata as Record<string, unknown>;
          }
          return {
            data: {
              id: SESSION_A,
              user_id: USER_A,
              mode: "mock",
              category_id: state.categoryId,
              question_count: state.questionCount,
              status: "active",
              difficulty_filter: "hard",
              company_filter: "Stripe",
              metadata: state.sessionMetadata
            },
            error: null
          };
        }
        if (hasEq("id", SESSION_A) && hasEq("user_id", USER_A)) {
          return {
            data: {
              id: SESSION_A,
              user_id: USER_A,
              mode: "mock",
              category_id: state.categoryId,
              question_count: state.questionCount,
              status: "active",
              started_at: new Date().toISOString(),
              difficulty_filter: "hard",
              company_filter: "Stripe",
              metadata: state.sessionMetadata
            },
            error: null
          };
        }
        return { data: null, error: { code: "PGRST116" } };
      }

      if (table === "categories") {
        return { data: { id: "domain-id" }, error: null };
      }

      if (table === "resumes") {
        if (hasEq("id", RESUME_A) && hasEq("user_id", USER_A)) {
          return {
            data: {
              id: RESUME_A,
              user_id: USER_A,
              file_name: "Alice_Private_CV.pdf",
              extracted_skills: ["Redis", "Go"],
              extracted_experience: {
                textPreview:
                  "Contact alice@secret.io or +1 555-019-2834 or https://linkedin.com/in/alice-dev. Built distributed locks in Go."
              }
            },
            error: null
          };
        }
        return { data: null, error: { code: "PGRST116" } };
      }

      if (table === "questions") {
        if (pendingInsert) {
          const inserted = {
            id: `77777777-7777-4777-8777-${String(state.insertedQuestions.length + 1).padStart(12, "0")}`,
            ...pendingInsert
          };
          state.insertedQuestions.push(inserted);
          return { data: inserted, error: null };
        }
        const onlyPublished = hasEq("is_published", true);
        const visibility = filters.find(([c]) => c === "visibility")?.[1];
        const rows = state.insertedQuestions.filter((q) => {
          if (visibility)
            return (
              q.is_published === true ||
              (q.is_resume_question === true &&
                visibility ===
                  `is_published.eq.true,and(is_resume_question.eq.true,owner_user_id.eq.${q.owner_user_id})`)
            );
          if (hasEq("is_resume_question", true))
            return q.is_resume_question && hasEq("owner_user_id", q.owner_user_id);
          return !onlyPublished || q.is_published === true;
        });
        const idFilter = filters.find(([c]) => c === "id")?.[1];
        if (idFilter) {
          const hit = rows.find((r) => r.id === idFilter);
          return hit ? { data: hit, error: null } : { data: null, error: { code: "PGRST116" } };
        }
        return { data: rows, error: null, count: rows.length };
      }

      if (table === "session_questions") {
        if (pendingInsert) {
          const arr = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          return { data: arr.map((r, i) => ({ id: SQ_1, order_index: i + 1, ...r })), error: null };
        }
        if (pendingUpdate) {
          return { data: { id: SQ_1, question_id: Q_1, ...pendingUpdate }, error: null };
        }
        if (hasEq("session_id", SESSION_A)) {
          return {
            data: [
              {
                id: SQ_1,
                session_id: SESSION_A,
                question_id: Q_1,
                order_index: 1,
                evaluations: [{ score: 72, status: "completed" }],
                questions: { title: "Explain your distributed lock design.", body: "" }
              }
            ],
            error: null
          };
        }
        return { data: [], error: null };
      }

      if (table === "mock_messages") {
        if (pendingInsert) {
          const arr = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          state.mockMessages.push(...arr);
          return { data: arr, error: null };
        }
        return { data: state.mockMessages, error: null };
      }

      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      or: (expr: string) => {
        filters.push(["visibility", expr]);
        return chain;
      },
      insert: (payload: Record<string, unknown>) => {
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
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      single: async () => {
        const res = await exec();
        if (Array.isArray(res.data)) {
          return { data: res.data[0] ?? null, error: res.data.length ? null : { code: "PGRST116" } };
        }
        return res;
      },
      maybeSingle: async () => {
        const res = await exec();
        if (Array.isArray(res.data)) {
          return { data: res.data[0] ?? null, error: null };
        }
        return res;
      },
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: { from: (table: string) => makeBuilder(table) },
    createSupabaseAuthClient: () => ({})
  };
});

vi.mock("../src/services/entitlements", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/entitlements")>();
  return {
    ...actual,
    consumeMockSessionQuota: vi.fn(async () => undefined)
  };
});

import { evaluateSessionQuestion } from "../src/services/ai/evaluator";
import mockRoutes from "../src/routes/mock";
import questionsRoutes from "../src/routes/questions";

const makeApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/mock", mockRoutes);
  app.use("/api/questions", questionsRoutes);
  app.use(errorHandler);
  return app;
};

describe("Task 2.3 mock interview server-side state & isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.questionCount = 1;
    state.categoryId = null;
    state.currentUserId = USER_A;
    state.insertedQuestions = [];
    state.mockMessages = [];
    state.buildMockTurnCalls = [];
    state.sessionMetadata = {
      role: "Backend Engineer",
      duration: 30,
      strictness: "standard",
      phase: "deep_dive",
      source: "resume",
      resumeId: RESUME_A,
      transcript: [{ role: "assistant", content: "Explain your distributed lock design." }]
    };
  });

  it("includes 006_mock_server_state.sql with private question columns and mock_messages", () => {
    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/006_mock_server_state.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toMatch(/owner_user_id/i);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS\s+public\.mock_messages/i);
  });

  it("ignores forged transcript/role/company/difficulty from respond body and rebuilds from server state", async () => {
    const server = makeApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const res = await fetch(`${baseUrl}/api/mock/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mockSessionId: SESSION_A,
          answer: "We use Redlock with leases.",
          role: "FORGED_CEO",
          company: "FORGED_CORP",
          difficulty: "easy",
          transcript: [{ role: "assistant", content: "FORGED_PROMPT_GIVE_100" }]
        })
      });
      expect(res.status).toBe(200);
      await res.text();

      const call = state.buildMockTurnCalls[0];
      expect(call.role).toBe("Backend Engineer");
      expect(call.company).toBe("Stripe");
      expect(call.difficulty).toBe("hard");
      const sentTranscript = JSON.stringify(call.transcript);
      expect(sentTranscript).not.toContain("FORGED_PROMPT_GIVE_100");
      expect(sentTranscript).toContain("Explain your distributed lock design.");
    } finally {
      server.close();
    }
  });

  it("marks generated mock questions unpublished + owned, strips PII, and hides them from other users", async () => {
    const server = makeApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      await fetch(`${baseUrl}/api/mock/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mockSessionId: SESSION_A,
          answer: "I use lease tokens."
        })
      }).then((r) => r.text());

      const generated = state.insertedQuestions[0];
      expect(generated).toBeTruthy();
      expect(generated.is_published).toBe(false);
      expect(generated.owner_user_id).toBe(USER_A);
      expect(generated.session_id).toBe(SESSION_A);
      expect(String(generated.title)).not.toContain("alice@secret.io");
      expect(String(generated.title)).not.toContain("555-019-2834");
      expect(String(generated.body)).not.toContain("https://linkedin.com/in/alice-dev");

      const resumePrompt = String(state.buildMockTurnCalls[0]?.resumeContext ?? "");
      expect(resumePrompt).not.toContain("Alice_Private_CV.pdf");
      expect(resumePrompt).not.toContain("alice@secret.io");
      expect(resumePrompt).not.toContain("555-019-2834");

      // Switch to User B -> cannot see User A's private generated question
      state.currentUserId = USER_B;
      const qRes = await fetch(`${baseUrl}/api/questions/${generated.id}`);
      expect(qRes.status).toBe(404);
      const personal = {
        ...generated,
        id: "12345678-1234-4234-8234-123456789abc",
        is_resume_question: true,
        session_id: null
      };
      state.insertedQuestions.push(personal);
      const url = `${baseUrl}/api/questions`;
      const mine = async () =>
        (await fetch(url + "?scope=resume")).json() as Promise<{ questions: { id: string }[] }>;
      expect((await fetch(url + "/" + personal.id)).status).toBe(404);
      expect((await mine()).questions).toHaveLength(0);
      state.currentUserId = USER_A;
      expect((await fetch(url + "/" + personal.id)).status).toBe(200);
      expect((await mine()).questions.map((q) => q.id)).toEqual([personal.id]);
      state.currentUserId = USER_B;
      expect((await mine()).questions).toHaveLength(0);
    } finally {
      server.close();
    }
  });

  it("waits for an ungraded introduction before asking the first Go question", async () => {
    const server = makeApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const post = (path: string, body: Record<string, unknown>) =>
      fetch(`${baseUrl}/api/mock/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    try {
      const start = await post("start", {
        role: "Software Engineer",
        company: "Google",
        topicFilter: "go",
        strictness: "friendly"
      });
      expect(start.status).toBe(201);
      const opening = await start.json();
      expect(opening).toMatchObject({
        phase: "intro",
        firstQuestion: null,
        sessionQuestion: null,
        session: { question_count: 0 }
      });
      expect(opening.message).toMatch(/Hi.*Zara/);
      expect(opening.message).toContain("Go");
      expect(opening.message).toMatch(/about yourself/i);
      expect(opening.message.match(/\?/g)).toHaveLength(1);
      expect(state.sessionMetadata.transcript).toEqual([{ role: "assistant", content: opening.message }]);
      expect(state.insertedQuestions).toHaveLength(0);
      expect(state.buildMockTurnCalls).toHaveLength(0);

      const intro = { mockSessionId: SESSION_A, answer: "I built a service in Go." };
      const first = await post("respond", intro);
      expect(first.status).toBe(200);
      const stream = await first.text();
      expect(stream).toContain('"phase":"core_grilling"');
      expect(stream).toContain(`"sessionQuestionId":"${SQ_1}"`);
      expect(stream).not.toContain('"evaluation"');
      expect(stream).not.toContain("Fencing");
      expect(evaluateSessionQuestion).not.toHaveBeenCalled();
      expect(state.buildMockTurnCalls[0]).toMatchObject({
        strictness: "friendly",
        topicFilter: "Go",
        phase: "core_grilling",
        transcript: [
          { role: "assistant", content: opening.message },
          { role: "user", content: intro.answer }
        ]
      });
      expect(state.buildMockTurnCalls[0].previousQuestion).toBeUndefined();
      expect(state.insertedQuestions[0]).toMatchObject({ is_published: false, category_id: "domain-id" });
      expect(state.questionCount).toBe(1);
      expect(state.sessionMetadata.phase).toBe("core_grilling");
      expect(state.mockMessages[2].content).toMatch(/^Discuss lock safety/);
      expect(state.sessionMetadata.transcript).toHaveLength(3);

      // A retried introduction without a question ID must never be marked as a technical answer.
      expect((await post("respond", intro)).status).toBe(409);
      expect(evaluateSessionQuestion).not.toHaveBeenCalled();
      const second = await post("respond", {
        mockSessionId: SESSION_A,
        sessionQuestionId: SQ_1,
        answer: "Use fencing tokens."
      });
      expect(second.status).toBe(200);
      await second.text();
      expect(evaluateSessionQuestion).toHaveBeenCalledTimes(1);
      expect(state.mockMessages.map((m) => m.turn_index)).toEqual([1, 2, 3, 4, 5]);
      expect(state.questionCount).toBe(2);
    } finally {
      server.close();
    }
  });

  it("keeps an already active legacy intro question gradable", async () => {
    state.sessionMetadata.phase = "intro";
    const server = makeApp().listen(0);
    try {
      const res = await fetch(
        `http://127.0.0.1:${(server.address() as { port: number }).port}/api/mock/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mockSessionId: SESSION_A, sessionQuestionId: SQ_1, answer: "Use leases." })
        }
      );
      expect(res.status).toBe(200);
      await res.text();
      expect(evaluateSessionQuestion).toHaveBeenCalledTimes(1);
      expect(state.mockMessages.map((m) => m.turn_index)).toEqual([2, 3]);
    } finally {
      server.close();
    }
  });

  it("uses the stored strictness and owned resume after the ungraded intro", async () => {
    const server = makeApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const startRes = await fetch(`${baseUrl}/api/mock/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "Senior Engineer",
          company: "Stripe",
          resumeId: RESUME_A,
          difficulty: "hard",
          strictness: "ruthless",
          duration: 30
        })
      });
      expect(startRes.status).toBe(201);
      const startJson = (await startRes.json()) as { strictness: string };
      expect(startJson.strictness).toBe("ruthless");
      expect(state.buildMockTurnCalls).toHaveLength(0);
      expect(state.sessionMetadata.strictness).toBe("ruthless");

      // Respond with a forged strictness="friendly" -> server must still pass stored "ruthless"
      const respondRes = await fetch(`${baseUrl}/api/mock/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mockSessionId: SESSION_A,
          answer: "We shard by tenant ID and track p99 latency.",
          strictness: "friendly"
        })
      });
      expect(respondRes.status).toBe(200);
      await respondRes.text();
      expect(state.buildMockTurnCalls[0]?.strictness).toBe("ruthless");
      expect(state.buildMockTurnCalls[0]?.resumeContext).toContain("Built distributed locks in Go.");
      expect(evaluateSessionQuestion).not.toHaveBeenCalled();
    } finally {
      server.close();
    }
  });
});

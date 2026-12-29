import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const SESSION_A = "33333333-3333-4333-8333-333333333333";
const SQ_A = "44444444-4444-4444-8444-444444444444";
const QUESTION_A = "55555555-5555-4555-8555-555555555555";
const RESUME_A = "66666666-6666-4666-8666-666666666666";

const dbLog = vi.hoisted(() => ({
  currentUserId: "22222222-2222-4222-8222-222222222222",
  queries: [] as Array<{ table: string; op: string; filters: Array<[string, unknown]> }>
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: dbLog.currentUserId,
      email: "userb@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: { id: dbLog.currentUserId, email: "userb@example.com", plan: "pro" } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let recorded = false;
    const record = (op: string) => {
      if (!recorded) {
        recorded = true;
        dbLog.queries.push({ table, op, filters: [...filters] });
      }
    };

    const resolveQuery = async () => {
      // Simulate strict DB ownership check: only UUID_A owns SESSION_A, SQ_A, RESUME_A
      const hasEq = (col: string, val: unknown) => filters.some(([c, v]) => c === col && v === val);
      if (table === "sessions") {
        if (hasEq("id", SESSION_A) && (!filters.some(([c]) => c === "user_id") || hasEq("user_id", UUID_A))) {
          return { data: { id: SESSION_A, user_id: UUID_A, mode: "mock", status: "active", metadata: {} }, error: null };
        }
        return { data: null, error: { code: "PGRST116" } };
      }
      if (table === "session_questions") {
        const sqUserOk = !filters.some(([c]) => c === "sessions.user_id") || hasEq("sessions.user_id", UUID_A);
        if ((hasEq("session_id", SESSION_A) || hasEq("id", SQ_A)) && sqUserOk) {
          return {
            data: [
              {
                id: SQ_A,
                session_id: SESSION_A,
                question_id: QUESTION_A,
                sessions: { user_id: UUID_A },
                questions: { id: QUESTION_A, title: "Q", body: "B", expected_answer: "E", rubric: {}, tags: ["dsa"] }
              }
            ],
            error: null
          };
        }
        return { data: null, error: { code: "PGRST116" } };
      }
      if (table === "resumes") {
        if (hasEq("id", RESUME_A) && hasEq("user_id", UUID_A)) {
          return { data: { id: RESUME_A, user_id: UUID_A, file_name: "a.pdf", extracted_skills: [], extracted_experience: {} }, error: null };
        }
        return { data: null, error: { code: "PGRST116" } };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => {
        record("select");
        return chain;
      },
      insert: () => {
        record("insert");
        return chain;
      },
      update: () => {
        record("update");
        return chain;
      },
      delete: () => {
        record("delete");
        return chain;
      },
      eq: (col: string, val: unknown) => {
        filters.push([col, val]);
        return chain;
      },
      is: () => chain,
      not: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      single: async () => {
        const res = await resolveQuery();
        if (Array.isArray(res.data)) {
          return { data: res.data[0] ?? null, error: res.data.length ? null : { code: "PGRST116" } };
        }
        return res;
      },
      maybeSingle: async () => {
        const res = await resolveQuery();
        if (Array.isArray(res.data)) return { data: res.data[0] ?? null, error: null };
        return res;
      },
      then: (resolve: (v: unknown) => void) => resolveQuery().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      storage: { from: () => ({ upload: async () => ({ error: null }) }) }
    },
    createSupabaseAuthClient: () => ({})
  };
});

import sessionRoutes from "../src/routes/sessions";
import evaluateRoutes from "../src/routes/evaluate";
import mockRoutes from "../src/routes/mock";

describe("authorization repository layer & IDOR protection", () => {
  beforeEach(() => {
    dbLog.currentUserId = UUID_B;
    dbLog.queries = [];
  });

  it("controllers delegate session/evaluation/resume queries to repositories instead of raw supabase.from()", () => {
    const controllersDir = path.resolve(__dirname, "../src/controllers");
    for (const file of ["sessionController.ts", "evaluateController.ts", "resumeController.ts"]) {
      const content = fs.readFileSync(path.join(controllersDir, file), "utf8");
      expect(content, `Raw supabase.from() on owned tables found in ${file}`).not.toMatch(
        /supabase\.from\(\s*["'](sessions|session_questions|evaluations|resumes)["']\s*\)/
      );
    }
  });

  it("completeSession verifies session ownership BEFORE reading session_questions/evaluations", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/sessions", sessionRoutes);
    app.use("/api/evaluate", evaluateRoutes);
    app.use("/api/mock", mockRoutes);
    app.use(errorHandler);

    const server = app.listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const completeRes = await fetch(`${baseUrl}/api/sessions/${SESSION_A}/complete`, { method: "PATCH" });
      expect(completeRes.status).toBe(404);
      const queriedTables = dbLog.queries.map((q) => q.table);
      expect(queriedTables[0]).toBe("sessions");
      expect(queriedTables).not.toContain("session_questions");
      expect(queriedTables).not.toContain("evaluations");

      // Cross-user checks across sessions, evaluate, mock
      expect((await fetch(`${baseUrl}/api/sessions/${SESSION_A}`)).status).toBe(404);
      expect((await fetch(`${baseUrl}/api/sessions/${SESSION_A}/results`)).status).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/sessions/${SESSION_A}/answer`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ questionId: QUESTION_A, userAnswer: "forged" })
          })
        ).status
      ).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/evaluate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionQuestionId: SQ_A })
          })
        ).status
      ).toBe(404);
      expect((await fetch(`${baseUrl}/api/mock/${SESSION_A}/report`)).status).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/mock/integrity`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: SESSION_A, type: "tab_hidden", label: "x" })
          })
        ).status
      ).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/mock/respond`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mockSessionId: SESSION_A, answer: "hello" })
          })
        ).status
      ).toBe(404);
      expect(
        (
          await fetch(`${baseUrl}/api/sessions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "practice", resumeId: RESUME_A })
          })
        ).status
      ).toBe(404);
    } finally {
      server.close();
    }
  });
});

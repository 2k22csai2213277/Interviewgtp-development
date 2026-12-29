import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const RESUME_ID = "22222222-2222-4222-8222-222222222222";

const state = vi.hoisted(() => ({
  removedStoragePaths: [] as string[],
  deletedResumes: [] as string[],
  deletedAuthUsers: [] as string[],
  stripeCanceledSubs: [] as string[],
  stripeDeletedCustomers: [] as string[],
  purgedLogsBefore: null as string | null,
  resumes: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "11111111-1111-4111-8111-111111111111",
      file_url: "11111111-1111-4111-8111-111111111111/cv.pdf",
      file_name: "cv.pdf",
      extracted_skills: ["go"],
      created_at: "2026-05-01T00:00:00Z"
    }
  ] as Array<Record<string, unknown>>
}));

vi.mock("stripe", () => ({
  default: class {
    subscriptions = {
      cancel: vi.fn(async (id: string) => {
        state.stripeCanceledSubs.push(id);
        return {};
      })
    };
    customers = {
      del: vi.fn(async (id: string) => {
        state.stripeDeletedCustomers.push(id);
        return {};
      })
    };
  }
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
        plan: "pro",
        stripe_customer_id: "cus_123",
        stripe_subscription_id: "sub_123"
      } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!,
  invalidateAuthCache: vi.fn(),
  revokeAuthToken: vi.fn()
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    const filters: Array<[string, unknown, string]> = [];
    let isDelete = false;
    const eqVal = (col: string) => filters.find(([c, op]) => c === col && op === "eq")?.[2];

    const exec = async () => {
      if (table === "resumes") {
        const id = eqVal("id");
        const userId = eqVal("user_id");
        if (isDelete) {
          if (id) {
            const idx = state.resumes.findIndex((r) => r.id === id && r.user_id === userId);
            if (idx === -1) return { data: null, error: { code: "PGRST116" } };
            const [removed] = state.resumes.splice(idx, 1);
            state.deletedResumes.push(String(removed.id));
            return { data: removed, error: null };
          }
          state.resumes = state.resumes.filter((r) => r.user_id !== userId);
          return { data: [], error: null };
        }
        const filtered = state.resumes.filter(
          (r) => (!id || r.id === id) && (!userId || r.user_id === userId)
        );
        return { data: filtered, error: null };
      }
      if (table === "ai_evaluation_logs" && isDelete) {
        const ltVal = filters.find(([c, op]) => c === "created_at" && op === "lt")?.[2];
        state.purgedLogsBefore = String(ltVal ?? "");
        return { data: [], error: null, count: 2 };
      }
      if (table === "profiles") {
        return { data: [{ id: USER_ID, email: "user@example.com", plan: "pro" }], error: null };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      update: () => chain,
      upsert: () => ({ select: async () => ({ data: [{ id: "job-del-pg-1" }], error: null }) }),
      delete: () => {
        isDelete = true;
        return chain;
      },
      eq: (col: string, val: unknown) => {
        filters.push([col, "eq", val]);
        return chain;
      },
      lt: (col: string, val: unknown) => {
        filters.push([col, "lt", val]);
        return chain;
      },
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      single: async () => {
        const res = await exec();
        if (Array.isArray(res.data)) {
          return { data: res.data[0] ?? null, error: res.data.length ? null : { code: "PGRST116" } };
        }
        return res;
      },
      maybeSingle: async () => {
        const res = await exec();
        if (Array.isArray(res.data)) return { data: res.data[0] ?? null, error: null };
        return res;
      },
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          remove: async (paths: string[]) => {
            state.removedStoragePaths.push(...paths);
            return { data: [], error: null };
          }
        })
      }
    },
    createSupabaseAuthClient: () => ({
      auth: {
        admin: {
          deleteUser: vi.fn(async (id: string) => {
            state.deletedAuthUsers.push(id);
            return { data: {}, error: null };
          })
        }
      }
    })
  };
});

import authRoutes from "../src/routes/auth";
import resumeRoutes from "../src/routes/resume";

describe("Task 2.7 resume extraction, deletion, export, and AI log retention", () => {
  beforeEach(() => {
    state.removedStoragePaths = [];
    state.deletedResumes = [];
    state.deletedAuthUsers = [];
    state.stripeCanceledSubs = [];
    state.stripeDeletedCustomers = [];
    state.purgedLogsBefore = null;
    state.resumes = [
      {
        id: RESUME_ID,
        user_id: USER_ID,
        file_url: `${USER_ID}/cv.pdf`,
        file_name: "cv.pdf",
        extracted_skills: ["go"],
        created_at: "2026-05-01T00:00:00Z"
      }
    ];
  });

  it("extracts skills with strict word-boundaries and alias map without substring false positives", async () => {
    const { extractResumeSkills } = await import("../src/lib/skillExtractor");
    const adversarial =
      "Worked at Google building Good algorithms, MongoDB tooling, JavaScript React.js web apps, and MySQL queries.";
    const extracted = extractResumeSkills(adversarial);

    expect(extracted).not.toContain("go");
    expect(extracted).not.toContain("java");
    expect(extracted).not.toContain("sql");
    expect(extracted).toContain("javascript");
    expect(extracted).toContain("mysql");
    expect(extracted).toContain("react");

    const positive = "Built Golang services, PostgreSQL schemas, Java REST APIs, and ANSI SQL reports.";
    expect(extractResumeSkills(positive)).toEqual(expect.arrayContaining(["go", "postgres", "java", "sql"]));
  });

  it("centralizes rubric constant, removes dead generateResumeQuestions, and adds consent UI", () => {
    const resumeCtrlSrc = fs.readFileSync(path.resolve(__dirname, "../src/controllers/resumeController.ts"), "utf8");
    expect(resumeCtrlSrc).not.toMatch(/generateResumeQuestions/);

    const rubricPath = path.resolve(__dirname, "../src/lib/rubric.ts");
    expect(fs.existsSync(rubricPath)).toBe(true);

    const serverSrc = path.resolve(__dirname, "../src");
    for (const rel of ["controllers/resumeController.ts", "routes/mock.ts", "services/supabase/questionRefresh.ts", "services/supabase/topicQuestions.ts"]) {
      const code = fs.readFileSync(path.join(serverSrc, rel), "utf8");
      expect(code, `${rel} still duplicates total_points: 100`).not.toMatch(/total_points:\s*100/);
    }

    const dashboardUi = fs.readFileSync(path.resolve(__dirname, "../../client/src/pages/Dashboard.tsx"), "utf8");
    const mockUi = fs.readFileSync(path.resolve(__dirname, "../../client/src/components/mock/MockLobby.tsx"), "utf8");
    expect(dashboardUi).toMatch(/third-party AI/i);
    expect(mockUi).toMatch(/third-party AI/i);
  });

  it("supports DELETE /api/resume/:id, GET /api/auth/me/export, DELETE /api/auth/me, and AI log purge", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/resume", resumeRoutes);
    app.use("/api/auth", authRoutes);
    app.use(errorHandler);
    const server = app.listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const exportRes = await fetch(`${baseUrl}/api/auth/me/export`);
      expect(exportRes.status).toBe(200);
      const exportData = (await exportRes.json()) as Record<string, unknown>;
      expect(exportData.profile).toBeTruthy();
      expect(Array.isArray(exportData.resumes)).toBe(true);

      const delResumeRes = await fetch(`${baseUrl}/api/resume/${RESUME_ID}`, { method: "DELETE" });
      expect(delResumeRes.status).toBe(200);
      expect(state.deletedResumes).toContain(RESUME_ID);
      expect(state.removedStoragePaths).toContain(`${USER_ID}/cv.pdf`);

      const delMissingRes = await fetch(`${baseUrl}/api/resume/${RESUME_ID}`, { method: "DELETE" });
      expect(delMissingRes.status).toBe(404);

      const { config } = await import("../src/config");
      const prevStripe = config.stripeSecretKey;
      config.stripeSecretKey = "sk_test_123";
      try {
        const delAccountRes = await fetch(`${baseUrl}/api/auth/me`, { method: "DELETE" });
        expect(delAccountRes.status).toBe(202);
        const delBody = (await delAccountRes.json()) as { status?: string };
        expect(delBody.status).toBe("scheduled");
      } finally {
        config.stripeSecretKey = prevStripe;
      }

      const { purgeExpiredAiEvaluationLogs } = await import("../src/jobs/aiLogRetention");
      await purgeExpiredAiEvaluationLogs(30);
      expect(state.purgedLogsBefore).toBeTruthy();
    } finally {
      server.close();
    }
  });
});

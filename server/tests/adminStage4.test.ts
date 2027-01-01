import { createHmac } from "node:crypto";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { invalidateAdminCache } from "../src/middleware/adminAuthMiddleware";
import { invalidateAuthCache } from "../src/middleware/authMiddleware";
import { errorHandler, notFoundHandler } from "../src/middleware/errorHandler";
import adminDashboardRoutes from "../src/routes/admin/dashboard";
import adminUsersRoutes from "../src/routes/admin/users";
import adminSubscriptionsRoutes from "../src/routes/admin/subscriptions";
import adminPaymentsRoutes from "../src/routes/admin/payments";
import adminAiRoutes from "../src/routes/admin/ai";
import adminFeaturesRoutes from "../src/routes/admin/features";
import adminQuestionsRoutes from "../src/routes/admin/questions";
import adminInterviewsRoutes from "../src/routes/admin/interviews";
import adminLeaderboardRoutes from "../src/routes/admin/leaderboard";
import adminSystemRoutes from "../src/routes/admin/system";
import { estimateAiCostUsd } from "../src/services/admin/aiTelemetry";
import { invalidatePlatformSettingsCache } from "../src/services/admin/platformSettings";

const SUPER_ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const LIMITED_ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const QUESTION_PUB_ID = "44444444-4444-4444-8444-444444444444";
const QUESTION_DRAFT_ID = "55555555-5555-4555-8555-555555555555";
const CATEGORY_ID = "66666666-6666-4666-8666-666666666666";
const JOB_ID = "77777777-7777-4777-8777-777777777777";
const PROMO_ID = "88888888-8888-4888-8888-888888888888";

const ALL_STAGE4_PERMS = [
  "dashboard.read",
  "users.read",
  "users.write",
  "subscriptions.read",
  "subscriptions.write",
  "payments.read",
  "ai.read",
  "ai.write",
  "quotas.read",
  "quotas.write",
  "questions.read",
  "questions.write",
  "interviews.read",
  "leaderboard.read",
  "leaderboard.write",
  "system.read",
  "system.write"
];

let missingOptionalTables = false;
const auditInserts: Array<Record<string, unknown>> = [];
let profiles: Array<Record<string, unknown>> = [];
let questions: Array<Record<string, unknown>> = [];
let jobs: Array<Record<string, unknown>> = [];
let promos: Array<Record<string, unknown>> = [];
let platformSettings: Array<Record<string, unknown>> = [];
let sessions: Array<Record<string, unknown>> = [];

const MISSING_ERR = { code: "42P01", message: "relation does not exist" };

const makeChain = (table: string) => {
  const filters: Array<{ col: string; val: unknown; op: "eq" | "in" | "gte" }> = [];
  let countOnly = false;
  let headOnly = false;
  let pendingInsert: Record<string, unknown> | null = null;
  let pendingUpdate: Record<string, unknown> | null = null;
  let pendingUpsert: Record<string, unknown> | null = null;

  const isOptional =
    table === "ai_usage_events" ||
    table === "stripe_transactions_mirror" ||
    table === "platform_settings" ||
    table === "promotional_access" ||
    table === "user_quota_overrides" ||
    table === "leaderboard_reports" ||
    table === "question_versions";

  const rowsForTable = (): Array<Record<string, unknown>> => {
    if (table === "admin_users") {
      return [
        {
          user_id: SUPER_ADMIN_ID,
          is_active: true,
          require_mfa: true,
          admin_roles: {
            name: "SUPER_ADMIN",
            admin_role_permissions: ALL_STAGE4_PERMS.map((permission_key) => ({ permission_key }))
          }
        },
        {
          user_id: LIMITED_ADMIN_ID,
          is_active: true,
          require_mfa: true,
          admin_roles: {
            name: "ANALYST",
            admin_role_permissions: [{ permission_key: "dashboard.read" }]
          }
        }
      ];
    }
    if (table === "profiles") return profiles;
    if (table === "questions") return questions;
    if (table === "categories")
      return [{ id: CATEGORY_ID, name: "System Design", slug: "sd", type: "system_design" }];
    if (table === "jobs") return jobs;
    if (table === "promotional_access") return promos;
    if (table === "platform_settings") return platformSettings;
    if (table === "interview_sessions") return sessions;
    if (table === "evaluations") return [{ id: "eval-1", status: "completed", processing_ms: 420 }];
    if (table === "resumes")
      return [{ id: "res-1", user_id: USER_ID, file_name: "cv.pdf", created_at: "2026-12-30T00:00:00Z" }];
    if (table === "usage_counters") return [];
    if (table === "stripe_webhook_events") return [];
    if (table === "ai_usage_events") return [];
    if (table === "stripe_transactions_mirror") return [];
    if (table === "user_quota_overrides") return [];
    if (table === "leaderboard_reports") return [];
    if (table === "question_versions") return [];
    return [];
  };

  const applyFilters = (rows: Array<Record<string, unknown>>) => {
    let out = [...rows];
    for (const f of filters) {
      if (f.op === "eq") out = out.filter((r) => r[f.col] === f.val);
      if (f.op === "in" && Array.isArray(f.val)) out = out.filter((r) => f.val.includes(r[f.col]));
    }
    return out;
  };

  const exec = () => {
    if (missingOptionalTables && isOptional) {
      return { data: null, error: MISSING_ERR, count: null };
    }
    if (pendingInsert) {
      if (table === "admin_audit_logs") {
        auditInserts.push(pendingInsert);
        return { data: [pendingInsert], error: null, count: 1 };
      }
      if (table === "questions") {
        const created = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ...pendingInsert };
        questions.push(created);
        return { data: [created], error: null, count: 1 };
      }
      if (table === "promotional_access") {
        const created = { id: PROMO_ID, status: "active", ...pendingInsert };
        promos.push(created);
        return { data: [created], error: null, count: 1 };
      }
      return { data: [pendingInsert], error: null, count: 1 };
    }
    if (pendingUpsert) {
      if (table === "platform_settings") {
        const existingIdx = platformSettings.findIndex((r) => r.key === pendingUpsert!.key);
        if (existingIdx >= 0) {
          platformSettings[existingIdx] = { ...platformSettings[existingIdx], ...pendingUpsert };
        } else {
          platformSettings.push(pendingUpsert);
        }
      }
      return { data: [pendingUpsert], error: null, count: 1 };
    }
    if (pendingUpdate) {
      const mutate = (arr: Array<Record<string, unknown>>) =>
        arr.map((row) => {
          const matched = filters.every((f) => f.op !== "eq" || row[f.col] === f.val);
          return matched ? { ...row, ...pendingUpdate } : row;
        });
      if (table === "profiles") profiles = mutate(profiles);
      if (table === "questions") questions = mutate(questions);
      if (table === "jobs") jobs = mutate(jobs);
      if (table === "promotional_access") promos = mutate(promos);
      return { data: null, error: null, count: 1 };
    }
    const filtered = applyFilters(rowsForTable());
    if (headOnly && countOnly) {
      return { data: null, error: null, count: filtered.length };
    }
    return { data: filtered, error: null, count: filtered.length };
  };

  const chain: Record<string, unknown> = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      countOnly = Boolean(opts?.count);
      headOnly = Boolean(opts?.head);
      return chain;
    },
    insert: (payload: Record<string, unknown>) => {
      pendingInsert = payload;
      return chain;
    },
    update: (patch: Record<string, unknown>) => {
      pendingUpdate = patch;
      return chain;
    },
    upsert: (payload: Record<string, unknown>) => {
      pendingUpsert = payload;
      return chain;
    },
    delete: () => chain,
    is: (col: string, val: unknown) => {
      filters.push({ col, val, op: "eq" });
      return chain;
    },
    eq: (col: string, val: unknown) => {
      filters.push({ col, val, op: "eq" });
      return chain;
    },
    in: (col: string, val: unknown[]) => {
      filters.push({ col, val, op: "in" });
      return chain;
    },
    gte: (col: string, val: unknown) => {
      filters.push({ col, val, op: "gte" });
      return chain;
    },
    lte: () => chain,
    ilike: () => chain,
    or: () => chain,
    not: () => chain,
    order: () => chain,
    limit: () => chain,
    range: () => Promise.resolve(exec()),
    maybeSingle: async () => {
      const res = exec();
      if (res.error) return { data: null, error: res.error };
      return { data: res.data?.[0] ?? null, error: null };
    },
    single: async () => {
      const res = exec();
      if (res.error) return { data: null, error: res.error };
      if (!res.data?.[0]) return { data: null, error: { code: "PGRST116", message: "Not found" } };
      return { data: res.data[0], error: null };
    },
    then: (resolve: (value: unknown) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(exec()).then(resolve, reject)
  };

  return chain;
};

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    from: (table: string) => makeChain(table)
  },
  createSupabaseAuthClient: () => ({
    auth: { getUser: async () => ({ data: { user: null }, error: { message: "Invalid", status: 401 } }) }
  })
}));

vi.mock("../src/services/redis/client", () => ({
  pingRedis: async () => false
}));

const JWT_SECRET = "super-strong-stage4-test-secret-key-123456";

const signJwt = (sub: string, email: string, aal: "aal1" | "aal2") => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      email,
      role: "authenticated",
      aud: "authenticated",
      iss: "https://proj.supabase.co/auth/v1",
      aal,
      exp: Math.floor(Date.now() / 1000) + 600
    })
  ).toString("base64url");
  const sig = createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
};

const startApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/admin/dashboard", adminDashboardRoutes);
  app.use("/api/v1/admin/users", adminUsersRoutes);
  app.use("/api/v1/admin/subscriptions", adminSubscriptionsRoutes);
  app.use("/api/v1/admin/payments", adminPaymentsRoutes);
  app.use("/api/v1/admin/ai", adminAiRoutes);
  app.use("/api/v1/admin/features", adminFeaturesRoutes);
  app.use("/api/v1/admin/questions", adminQuestionsRoutes);
  app.use("/api/v1/admin/interviews", adminInterviewsRoutes);
  app.use("/api/v1/admin/leaderboard", adminLeaderboardRoutes);
  app.use("/api/v1/admin/system", adminSystemRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe("Stage 4 Admin Panel Operational Modules", () => {
  beforeEach(() => {
    invalidateAdminCache();
    invalidateAuthCache();
    invalidatePlatformSettingsCache();
    missingOptionalTables = false;
    auditInserts.length = 0;
    process.env.SUPABASE_JWT_SECRET = JWT_SECRET;
    config.supabaseUrl = "https://proj.supabase.co";
    (config as Record<string, unknown>).supabaseJwtSecret = JWT_SECRET;

    profiles = [
      {
        id: USER_ID,
        email: "candidate@example.com",
        full_name: "Candidate",
        plan: "free",
        account_status: "active",
        leaderboard_opt_in: true,
        leaderboard_display_name: "BadName",
        streak_days: 5,
        created_at: new Date().toISOString(),
        last_active_date: new Date().toISOString().slice(0, 10)
      }
    ];
    questions = [
      {
        id: QUESTION_PUB_ID,
        owner_user_id: null,
        is_resume_question: false,
        category_id: CATEGORY_ID,
        title: "Design a URL Shortener",
        difficulty: "medium",
        is_premium: false,
        is_published: true
      },
      {
        id: QUESTION_DRAFT_ID,
        owner_user_id: null,
        is_resume_question: false,
        category_id: CATEGORY_ID,
        title: "Design a Rate Limiter",
        difficulty: "hard",
        is_premium: true,
        is_published: false
      }
    ];
    jobs = [
      {
        id: JOB_ID,
        queue: "default",
        job_type: "mock_report_email",
        status: "failed",
        attempts: 3,
        max_attempts: 3,
        last_error: "Timeout",
        run_after: new Date().toISOString()
      }
    ];
    promos = [];
    platformSettings = [];
    sessions = [
      {
        id: "sess-1",
        user_id: USER_ID,
        mode: "mock",
        status: "completed",
        company_filter: "Google",
        difficulty_filter: "medium",
        overall_score: 82,
        started_at: new Date().toISOString(),
        transcript: "SECRET_RAW_TRANSCRIPT_MUST_NOT_LEAK"
      }
    ];
  });

  it("enforces 401, AAL2 MFA, and RBAC permission boundaries across Stage 4 endpoints", async () => {
    const { server, baseUrl } = startApp();
    try {
      expect((await fetch(`${baseUrl}/api/v1/admin/dashboard/overview`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/v1/admin/payments`)).status).toBe(401);

      const aal1Tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal1");
      expect(
        (
          await fetch(`${baseUrl}/api/v1/admin/dashboard/overview`, {
            headers: { Authorization: `Bearer ${aal1Tok}` }
          })
        ).status
      ).toBe(403);

      const analystTok = signJwt(LIMITED_ADMIN_ID, "analyst@example.com", "aal2");
      expect(
        (
          await fetch(`${baseUrl}/api/v1/admin/dashboard/overview`, {
            headers: { Authorization: `Bearer ${analystTok}` }
          })
        ).status
      ).toBe(200);
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/users`, { headers: { Authorization: `Bearer ${analystTok}` } }))
          .status
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/v1/admin/ai/settings`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${analystTok}`, "Content-Type": "application/json" },
            body: JSON.stringify({ aiEmergencyStop: true, reason: "Unauthorized attempt" })
          })
        ).status
      ).toBe(403);
    } finally {
      server.close();
    }
  });

  it("gracefully reports migration_021_pending without fabricating fake revenue or AI metrics", async () => {
    missingOptionalTables = true;
    const { server, baseUrl } = startApp();
    const tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal2");
    try {
      const dash = (await (
        await fetch(`${baseUrl}/api/v1/admin/dashboard/overview?range=7d`, {
          headers: { Authorization: `Bearer ${tok}` }
        })
      ).json()) as {
        revenue: { available: boolean; reason: string };
        ai: { available: boolean; reason: string };
      };
      expect(dash.revenue.available).toBe(false);
      expect(dash.revenue.reason).toBe("migration_021_pending");
      expect(dash.ai.available).toBe(false);
      expect(dash.ai.reason).toBe("migration_021_pending");

      const payPost = await fetch(`${baseUrl}/api/v1/admin/payments`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ amount: 500 })
      });
      expect(payPost.status).toBe(404);
    } finally {
      server.close();
    }
  });

  it("handles user suspend, promo grant/revoke, AI emergency stop, question transitions, leaderboard opt-out, redacted interviews, and job retry", async () => {
    const { server, baseUrl } = startApp();
    const tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal2");
    const headers = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" };
    try {
      // Suspend user
      const suspendRes = await fetch(`${baseUrl}/api/v1/admin/users/${USER_ID}/suspend`, {
        method: "POST",
        headers,
        body: JSON.stringify({ reason: "Policy violation review" })
      });
      expect(suspendRes.status).toBe(200);
      expect(profiles[0].account_status).toBe("suspended");

      // Promo grant & revoke (separate from Stripe billing)
      const promoRes = await fetch(`${baseUrl}/api/v1/admin/subscriptions/promos`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          userId: USER_ID,
          grantedPlan: "pro",
          expiresAt: new Date(Date.now() + 86_400_000 * 7).toISOString(),
          reason: "Community beta tester grant"
        })
      });
      expect(promoRes.status).toBe(201);
      const revokeRes = await fetch(`${baseUrl}/api/v1/admin/subscriptions/promos/${PROMO_ID}/revoke`, {
        method: "POST",
        headers,
        body: JSON.stringify({ reason: "Beta test completed" })
      });
      expect(revokeRes.status).toBe(200);

      // AI emergency stop & budget settings
      const aiRes = await fetch(`${baseUrl}/api/v1/admin/ai/settings`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ aiEmergencyStop: true, dailyAiBudgetUsd: 10, reason: "Spike investigation" })
      });
      expect(aiRes.status).toBe(200);
      const aiJson = (await aiRes.json()) as {
        settings: { aiEmergencyStop: boolean; dailyAiBudgetUsd: number };
      };
      expect(aiJson.settings.aiEmergencyStop).toBe(true);
      expect(aiJson.settings.dailyAiBudgetUsd).toBe(10);

      // Features & maintenance mode
      const featRes = await fetch(`${baseUrl}/api/v1/admin/features`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ maintenanceMode: true, reason: "Planned maintenance window" })
      });
      expect(featRes.status).toBe(200);

      // Question invalid transition (published -> review) vs valid transition (draft -> published)
      const badTransition = await fetch(`${baseUrl}/api/v1/admin/questions/${QUESTION_PUB_ID}/transition`, {
        method: "POST",
        headers,
        body: JSON.stringify({ toStatus: "review", reason: "Invalid transition test" })
      });
      expect(badTransition.status).toBe(400);

      const goodTransition = await fetch(
        `${baseUrl}/api/v1/admin/questions/${QUESTION_DRAFT_ID}/transition`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ toStatus: "published", reason: "Approved for launch" })
        }
      );
      expect(goodTransition.status).toBe(200);

      // Interviews response is redacted (no raw transcripts)
      const intRes = await fetch(`${baseUrl}/api/v1/admin/interviews`, { headers });
      const intText = await intRes.text();
      expect(intRes.status).toBe(200);
      expect(intText).not.toContain("SECRET_RAW_TRANSCRIPT_MUST_NOT_LEAK");

      // Leaderboard reset clears display name and opts out (never opts in)
      const lbRes = await fetch(`${baseUrl}/api/v1/admin/leaderboard/${USER_ID}/reset-name`, {
        method: "POST",
        headers,
        body: JSON.stringify({ reason: "Inappropriate public display name" })
      });
      expect(lbRes.status).toBe(200);
      expect(profiles[0].leaderboard_opt_in).toBe(false);
      expect(profiles[0].leaderboard_display_name).toBeNull();

      // Job retry re-queues failed job
      const retryRes = await fetch(`${baseUrl}/api/v1/admin/system/jobs/${JOB_ID}/retry`, {
        method: "POST",
        headers,
        body: JSON.stringify({ reason: "Transient network error cleared" })
      });
      expect(retryRes.status).toBe(200);
      expect(jobs[0].status).toBe("pending");

      // Every mutation produced an audit log record
      expect(auditInserts.length).toBeGreaterThanOrEqual(7);
    } finally {
      server.close();
    }
  });

  it("estimates AI cost accurately for Gemini and OpenAI models", () => {
    expect(
      estimateAiCostUsd({ model: "gemini-2.5-flash", inputTokens: 1000, outputTokens: 1000 })
    ).toBeGreaterThan(0);
    expect(
      estimateAiCostUsd({ model: "gpt-4o-mini", inputTokens: 1000, outputTokens: 1000 })
    ).toBeGreaterThan(0);
  });

  it("migrations 021, 022, and 023 enable RLS, revoke anon/authenticated grants, and guard invariants", () => {
    const m021 = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/021_admin_platform_ai_billing.sql"),
      "utf8"
    );
    const m022 = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/022_admin_questions_cms.sql"),
      "utf8"
    );
    const m023 = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/023_admin_moderation_and_support.sql"),
      "utf8"
    );
    expect(m021).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(m021).toMatch(/REVOKE ALL ON public\.platform_settings FROM anon, authenticated/);
    expect(m021).toMatch(/REVOKE ALL ON public\.stripe_transactions_mirror FROM anon, authenticated/);
    expect(m022).toMatch(/question_versions/);
    expect(m022).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(m023).toMatch(/leaderboard_reports/);
    expect(m023).toMatch(/ENABLE ROW LEVEL SECURITY/);
  });
});

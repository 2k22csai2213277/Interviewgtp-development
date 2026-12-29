import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  userId: "11111111-1111-4111-8111-111111111111",
  plan: "pro" as "free" | "pro",
  resendSendError: null as { message: string } | null
}));

import { createApp } from "../src/app";
import { pdfParserDeps } from "../src/controllers/resumeController";

vi.mock("../src/middleware/authMiddleware", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/middleware/authMiddleware")>();
  return {
    ...actual,
    authMiddleware: (req: Request, _res: Response, next: NextFunction) => {
      req.user = {
        id: state.userId,
        email: "cov@example.com",
        accessToken: "tok",
        authMetadata: {},
        profile: {
          id: state.userId,
          email: "cov@example.com",
          plan: state.plan,
          full_name: "Coverage User",
          streak_days: 4,
          timezone: "UTC",
          mock_report_emails_enabled: true
        } as NonNullable<Request["user"]>["profile"]
      };
      next();
    }
  };
});

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async () =>
        state.resendSendError
          ? { data: null, error: state.resendSendError }
          : { data: { id: "email-1" }, error: null }
    };
  }
}));

vi.mock("../src/services/supabase/client", () => {
  const qRow = {
    id: "22222222-2222-4222-8222-222222222222",
    title: "Design Sharded KV Store",
    body: "Design a partitioned KV store.",
    difficulty: "medium",
    tags: ["system-design", "edition-2026"],
    company_tags: ["Google"],
    estimated_minutes: 20,
    avg_score: 78,
    attempt_count: 5,
    hint: "Consistent hashing",
    is_premium: false,
    is_published: true,
    expected_answer: "Consistent hashing ring with vnodes and quorum reads/writes",
    rubric: { correctness: 40, depth: 25, examples: 20, clarity: 15 },
    embedding: null,
    categories: { name: "System Design", slug: "system-design" }
  };

  const sessionRow = {
    id: "33333333-3333-4333-8333-333333333333",
    user_id: state.userId,
    mode: "mock",
    status: "completed",
    overall_score: 84,
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
    metadata: {
      integrityEvents: [{ type: "tab_hidden", label: "Switched tab", createdAt: new Date().toISOString() }],
      scorecard: {
        verdict: "Hire",
        overallSummary: "Clear partitioning tradeoffs.",
        redFlags: []
      }
    },
    session_questions: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        question_id: qRow.id,
        user_answer: "Consistent hashing with replication factor 3.",
        questions: qRow,
        evaluations: [{ score: 84, strengths: "Solid hashing", gaps: "Mention hinted handoff", suggestions: ["A", "B", "C"] }]
      }
    ]
  };

  return {
    createSupabaseAuthClient: () => ({}),
    supabase: {
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          remove: async () => ({ error: null })
        })
      },
      rpc: async (fn: string) => {
        if (fn === "record_user_activity_streak") {
          return { data: [{ streak_days: 4, last_active_date: "2026-12-18" }], error: null };
        }
        if (fn === "upsert_user_skill_atomic") {
          return { data: [{ id: "sk-1", topic: "system-design", mastery_score: 84 }], error: null };
        }
        return { data: [{ allowed: true, current_count: 1 }], error: null };
      },
      from: (table: string) => {
        const makeRes = (data: unknown) => Promise.resolve({ data, error: null, count: Array.isArray(data) ? data.length : 1 });
        const builder: Record<string, unknown> = {
          select: () => builder,
          eq: () => builder,
          gt: () => builder,
          not: () => builder,
          gte: () => builder,
          lte: () => builder,
          is: () => builder,
          in: () => builder,
          overlaps: () => builder,
          contains: () => builder,
          or: () => builder,
          order: () => builder,
          range: () => makeRes(table === "questions" ? [qRow] : []),
          limit: () =>
            makeRes(
              table === "questions"
                ? [qRow]
                : table === "sessions"
                  ? [sessionRow]
                  : table === "evaluations"
                    ? [{ score: 84, created_at: new Date().toISOString() }]
                    : table === "user_skills"
                      ? [{ id: "sk-1", topic: "system-design", mastery_score: 84, attempts: 2, next_review_at: new Date().toISOString() }]
                      : []
            ),
          maybeSingle: () =>
            makeRes(
              table === "evaluations"
                ? null
                : table === "session_questions"
                  ? {
                      id: "44444444-4444-4444-8444-444444444444",
                      session_id: sessionRow.id,
                      question_id: qRow.id,
                      user_answer: "Consistent hashing ring with vnodes and quorum consistency.",
                      questions: qRow,
                      sessions: { user_id: state.userId }
                    }
                  : { id: "row-1" }
            ),
          single: () => {
            if (table === "sessions") return makeRes(sessionRow);
            if (table === "questions") return makeRes(qRow);
            if (table === "profiles") return makeRes({ id: state.userId, plan: state.plan, timezone: "UTC", streak_days: 3 });
            if (table === "resumes") return makeRes({ id: "55555555-5555-4555-8555-555555555555", file_url: "u/a.pdf" });
            return makeRes({
              id: "44444444-4444-4444-8444-444444444444",
              session_id: sessionRow.id,
              question_id: qRow.id,
              user_answer: "Consistent hashing ring with vnodes and quorum consistency.",
              questions: qRow,
              sessions: { user_id: state.userId },
              score: 84
            });
          },
          upsert: () => builder,
          insert: () => builder,
          update: () => builder,
          delete: () => builder,
          then: (resolve: (val: unknown) => unknown) => {
            const payload =
              table === "categories"
                ? [{ id: "cat-1", slug: "system-design" }]
                : table === "user_skills"
                  ? [{ id: "sk-1", topic: "system-design", mastery_score: 84, attempts: 2, next_review_at: new Date().toISOString() }]
                  : table === "sessions"
                    ? [sessionRow]
                    : table === "profiles"
                      ? [{ id: state.userId, full_name: "Coverage User", email: "cov@example.com" }]
                      : table === "evaluations"
                        ? [{ score: 84, created_at: new Date().toISOString() }]
                        : [{ id: "item-1", status: "pending" }];
            return makeRes(payload).then(resolve);
          }
        };
        return builder;
      }
    }
  };
});

describe("Phase 5A: Server controllers, routes & services coverage expansion", () => {
  beforeEach(() => {
    state.plan = "pro";
    state.resendSendError = null;
    pdfParserDeps.loadUnpdf = async () => ({
      getDocumentProxy: async () => ({ numPages: 1 }),
      extractText: async () => ({ text: "TypeScript React Postgres Docker" })
    });
  });

  it("exercises analytics endpoints, cache operations, questions routes, and voice routes", async () => {
    const { cache } = await import("../src/services/redis/cache");
    cache.clearPrefix("analytics:");
    cache.clearPrefix("questions:");
    await cache.setJson("cov:k1", { ok: true }, 10);
    expect(await cache.getJson<{ ok: boolean }>("cov:k1")).toEqual({ ok: true });
    await cache.del("cov:k1");
    expect(await cache.getJson("cov:k1")).toBeNull();

    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const endpoints = [
        "/api/v1/analytics/summary",
        "/api/v1/analytics/skills",
        "/api/v1/analytics/scores?range=7d",
        "/api/v1/analytics/scores?range=30d",
        "/api/v1/analytics/scores?range=all",
        "/api/v1/analytics/weak-areas",
        "/api/v1/analytics/activity",
        "/api/v1/analytics/leaderboard",
        "/api/v1/analytics/due-reviews",
        "/api/v1/questions?section=written&difficulty=medium&company=Google&edition=2026&topic=system-design&search=sharded",
        "/api/v1/questions/edition",
        "/api/v1/questions/topics",
        "/api/v1/questions/daily",
        "/api/v1/questions/review",
        "/api/v1/questions/22222222-2222-4222-8222-222222222222"
      ];

      for (const pathUrl of endpoints) {
        const res = await fetch(`http://127.0.0.1:${port}${pathUrl}`);
        expect(res.status, `GET ${pathUrl} failed`).toBe(200);
      }

      const patchSkill = await fetch(`http://127.0.0.1:${port}/api/v1/analytics/skills`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "system-design", score: 84 })
      });
      expect([403, 404]).toContain(patchSkill.status);

      const readNotif = await fetch(`http://127.0.0.1:${port}/api/v1/analytics/due-reviews/read`, {
        method: "POST"
      });
      expect(readNotif.status).toBe(200);

      const voiceMissing = await fetch(`http://127.0.0.1:${port}/api/v1/voice/transcribe`, {
        method: "POST"
      });
      expect(voiceMissing.status).toBe(410);

      const voiceForm = new FormData();
      voiceForm.append("audio", new Blob(["webm"], { type: "audio/webm" }), "a.webm");
      const voiceGone = await fetch(`http://127.0.0.1:${port}/api/v1/voice/transcribe`, {
        method: "POST",
        body: voiceForm
      });
      expect(voiceGone.status).toBe(410);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("exercises evaluateController (JSON & SSE streaming) and resumeController upload/list", async () => {
    const { config } = await import("../src/config");
    const prevGemini = config.geminiApiKey;
    const prevOpenAi = config.openaiApiKey;
    config.geminiApiKey = "";
    config.openaiApiKey = "";

    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const evalRes = await fetch(`http://127.0.0.1:${port}/api/v1/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: "44444444-4444-4444-8444-444444444444" })
      });
      expect(evalRes.status).toBe(200);

      const streamRes = await fetch(`http://127.0.0.1:${port}/api/v1/evaluate?streaming=true`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionQuestionId: "44444444-4444-4444-8444-444444444444" })
      });
      expect(streamRes.status).toBe(200);
      const sseText = await streamRes.text();
      expect(sseText).toContain("event: evaluation");

      const listResumes = await fetch(`http://127.0.0.1:${port}/api/v1/resume`);
      expect(listResumes.status).toBe(200);

      const buildSamplePdf = () => {
        const stream = "BT /F1 12 Tf 72 720 Td (TypeScript React Node) Tj ET";
        const objs = [
          { id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" },
          { id: 2, body: "<< /Type /Pages /Kids [3 0 R] /Count 1 >>" },
          {
            id: 3,
            body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>"
          },
          { id: 4, body: `<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream` },
          { id: 5, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" }
        ];
        let pdf = "%PDF-1.4\n";
        const offsets: number[] = [];
        for (const o of objs) {
          offsets.push(Buffer.byteLength(pdf, "utf8"));
          pdf += `${o.id} 0 obj\n${o.body}\nendobj\n`;
        }
        const xrefStart = Buffer.byteLength(pdf, "utf8");
        pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
        for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
        pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
        return Buffer.from(pdf, "utf8");
      };

      const form = new FormData();
      form.append("aiConsent", "true");
      form.append("resume", new Blob([buildSamplePdf()], { type: "application/pdf" }), "cv.pdf");
      const uploadRes = await fetch(`http://127.0.0.1:${port}/api/v1/resume/upload`, {
        method: "POST",
        body: form
      });
      expect(uploadRes.status, await uploadRes.clone().text()).toBe(201);
    } finally {
      config.geminiApiKey = prevGemini;
      config.openaiApiKey = prevOpenAi;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("exercises mockReportEmail (skipped, sent, resend error) and requirePlan guard", async () => {
    const { config } = await import("../src/config");
    const prevKey = config.resendApiKey;
    const prevEmailEnabled = config.emailEnabled;

    const { sendMockInterviewReportEmail } = await import("../src/services/email/mockReportEmail");
    const user = {
      id: state.userId,
      email: "cov@example.com",
      accessToken: "t",
      authMetadata: {},
      profile: { id: state.userId, email: "cov@example.com", plan: "pro" } as never
    };

    try {
      config.emailEnabled = false;
      config.resendApiKey = "re_test_key";
      expect((await sendMockInterviewReportEmail("s-1", user)).status).toBe("skipped");

      config.emailEnabled = true;
      config.resendApiKey = "";
      expect((await sendMockInterviewReportEmail("s-1", user)).status).toBe("skipped");

      config.resendApiKey = "re_test_key";
      expect((await sendMockInterviewReportEmail("s-1", user)).status).toBe("sent");

      state.resendSendError = { message: "Bounce" };
      expect((await sendMockInterviewReportEmail("s-1", user)).status).toBe("failed");
    } finally {
      config.resendApiKey = prevKey;
      config.emailEnabled = prevEmailEnabled;
    }

    const { requireUser } = await import("../src/middleware/authMiddleware");
    expect(() => requireUser({} as Request)).toThrow(/Authentication required|Unauthorized/i);
  });
});

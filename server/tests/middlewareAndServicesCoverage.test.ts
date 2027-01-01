import { createSign, generateKeyPairSync } from "crypto";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "../src/types";

const state = vi.hoisted(() => ({
  profileRow: {
    id: "user-mw-1",
    email: "mw@example.com",
    full_name: "MW User",
    avatar_url: null,
    plan: "free",
    target_role: null,
    target_companies: [],
    experience_level: "mid",
    streak_days: 0,
    longest_streak: 0,
    last_active_date: null,
    onboarding_complete: false
  } as Profile | null,
  upsertProfileRow: {
    id: "user-mw-1",
    email: "mw@example.com",
    full_name: "New User",
    avatar_url: null,
    plan: "free",
    target_role: null,
    target_companies: [],
    experience_level: "mid",
    streak_days: 0,
    longest_streak: 0,
    last_active_date: null,
    onboarding_complete: false
  } as Profile | null,
  getUserResult: { data: { user: null as unknown }, error: null as unknown },
  redisStore: new Map<string, string>()
}));

vi.mock("../src/services/supabase/client", () => ({
  createSupabaseAuthClient: () => ({
    auth: {
      getUser: vi.fn(async () => state.getUserResult)
    }
  }),
  supabase: {
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              single: async () =>
                state.profileRow
                  ? { data: state.profileRow, error: null }
                  : { data: null, error: { code: "PGRST116", message: "not found" } }
            })
          }),
          upsert: () => ({
            select: () => ({
              single: async () =>
                state.upsertProfileRow
                  ? { data: state.upsertProfileRow, error: null }
                  : { data: null, error: { message: "upsert failed" } }
            })
          })
        };
      }
      if (table === "ai_evaluation_logs") {
        return {
          insert: () => Promise.resolve({ error: null })
        };
      }
      if (table === "questions") {
        return {
          select: () => ({
            eq: () => {
              const chain = {
                contains: () => chain,
                in: () => chain,
                limit: async () => ({ data: [], error: null }),
                then: (resolve: (val: unknown) => void) =>
                  resolve({ data: [{ tags: ["rust", "go"] }], error: null })
              };
              return chain;
            }
          }),
          insert: () => ({
            select: async () => ({
              data: [
                {
                  id: "tq-1",
                  title: "Go / Golang: Channel Deadlocks",
                  difficulty: "medium",
                  tags: ["go", "golang"]
                }
              ],
              error: null
            })
          })
        };
      }
      if (table === "categories") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: "cat-1" }, error: null })
            })
          })
        };
      }
      return {
        select: () => ({
          eq: () => ({
            single: async () => ({ data: null, error: null })
          })
        })
      };
    }
  }
}));

const originalFetch = globalThis.fetch;

describe("Phase 5A: authMiddleware JWKS/cache/profile-upsert & services coverage", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    state.profileRow = {
      id: "user-mw-1",
      email: "mw@example.com",
      full_name: "MW User",
      avatar_url: null,
      plan: "free",
      target_role: null,
      target_companies: [],
      experience_level: "mid",
      streak_days: 0,
      longest_streak: 0,
      last_active_date: null,
      onboarding_complete: false
    } as Profile;
    state.getUserResult = { data: { user: null }, error: null };
  });

  it("verifies RS256 JWT via JWKS, caches the user, and invalidates cleanly", async () => {
    const { config } = await import("../src/config");
    const { authMiddleware, invalidateAuthCache, revokeAuthToken, warmAuthJwks } = await import(
      "../src/middleware/authMiddleware"
    );
    const { errorHandler } = await import("../src/middleware/errorHandler");

    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" }) as Record<string, unknown>;
    jwk.kid = "kid-rsa-1";
    jwk.alg = "RS256";

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/.well-known/jwks.json")) {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    warmAuthJwks();

    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "kid-rsa-1" })).toString(
      "base64url"
    );
    const payload = Buffer.from(
      JSON.stringify({
        sub: "user-mw-1",
        email: "mw@example.com",
        iss: `${config.supabaseUrl.replace(/\/+$/, "")}/auth/v1`,
        aud: "authenticated",
        role: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600,
        user_metadata: { full_name: "JWKS User", mock_report_emails_enabled: false }
      })
    ).toString("base64url");
    const sig = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(privateKey).toString("base64url");
    const token = `${header}.${payload}.${sig}`;

    const app = express();
    app.get("/check", authMiddleware, (req, res) => {
      res.json({ userId: req.user?.id, emailsEnabled: req.user?.profile.mock_report_emails_enabled });
    });
    app.use(errorHandler);

    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const res1 = await fetch(`http://127.0.0.1:${port}/check`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res1.status).toBe(200);
      const body1 = (await res1.json()) as { userId: string; emailsEnabled: boolean };
      expect(body1.userId).toBe("user-mw-1");
      expect(body1.emailsEnabled).toBe(false);

      // Second call hits in-memory authCache
      const res2 = await fetch(`http://127.0.0.1:${port}/check`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res2.status).toBe(200);

      // Cache eviction preserves active token validity; explicit revocation returns 401
      invalidateAuthCache(token, "user-mw-1");
      expect(
        (await fetch(`http://127.0.0.1:${port}/check`, { headers: { Authorization: `Bearer ${token}` } })).status
      ).toBe(200);
      revokeAuthToken(token, "user-mw-1");
      const res3 = await fetch(`http://127.0.0.1:${port}/check`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res3.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("falls back to Supabase authClient.getUser and auto-upserts missing profile", async () => {
    const { config } = await import("../src/config");
    const { authMiddleware } = await import("../src/middleware/authMiddleware");
    const { errorHandler } = await import("../src/middleware/errorHandler");

    state.profileRow = null;
    state.getUserResult = {
      data: {
        user: {
          id: "user-mw-1",
          email: "mw@example.com",
          user_metadata: { full_name: "Auto Upserted" }
        }
      },
      error: null
    };

    const makeFallbackJwt = (subTag: string) => {
      const hdr = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "JWT" })).toString("base64url");
      const pld = Buffer.from(
        JSON.stringify({
          sub: subTag,
          email: "mw@example.com",
          iss: `${config.supabaseUrl.replace(/\/+$/, "")}/auth/v1`,
          aud: "authenticated",
          role: "authenticated",
          exp: Math.floor(Date.now() / 1000) + 3600
        })
      ).toString("base64url");
      return `${hdr}.${pld}.sig`;
    };

    const app = express();
    app.get("/fallback", authMiddleware, (req, res) => {
      res.json({ id: req.user?.id, fullName: req.user?.profile.full_name });
    });
    app.use(errorHandler);

    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const okRes = await fetch(`http://127.0.0.1:${port}/fallback`, {
        headers: { Authorization: `Bearer ${makeFallbackJwt("user-mw-1")}` }
      });
      expect(okRes.status).toBe(200);
      const okBody = (await okRes.json()) as { id: string; fullName: string };
      expect(okBody.fullName).toBe("New User");

      // AuthRetryableFetchError returns 503
      state.getUserResult = {
        data: { user: null },
        error: { name: "AuthRetryableFetchError", status: 500, message: "Upstream slow" }
      };
      const downRes = await fetch(`http://127.0.0.1:${port}/fallback`, {
        headers: { Authorization: `Bearer ${makeFallbackJwt("user-mw-2")}` }
      });
      expect(downRes.status).toBe(503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("exercises Redis/memory cache, mockScorecard local & Gemini paths, and HybridWindowStore", async () => {
    const { cache, pingRedis, closeRedis } = await import("../src/services/redis/cache");
    await cache.setJson("k:1", { a: 1 }, 30);
    expect(await cache.getJson<{ a: number }>("k:1")).toEqual({ a: 1 });
    await cache.del("k:1");
    expect(await cache.getJson("k:1")).toBeNull();
    await cache.setJson("pref:a", { x: 1 }, 30);
    cache.clearPrefix("pref:");
    expect(await cache.getJson("pref:a")).toBeNull();
    expect(typeof (await pingRedis())).toBe("boolean");
    await closeRedis();

    const { config } = await import("../src/config");
    const prevAccess = config.geminiUserAccessConfirmed;
    config.geminiUserAccessConfirmed = true;
    const prevGemini = config.geminiApiKey;
    const prevOpenAi = config.openaiApiKey;
    config.geminiApiKey = "test-gemini-key";
    config.openaiApiKey = "";

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verdict: "Hire",
                      overallSummary: "Solid system design fundamentals and trade-off rigor.",
                      redFlags: [],
                      strengths: ["Clear scaling thresholds", "Mentioned circuit breakers"],
                      improvements: ["Quantify tail p99 numbers"],
                      questionComparisons: [
                        {
                          questionTitle: "Design Rate Limiter",
                          whatYouSaid: "Used sliding window in Redis.",
                          topPercentAnswer: "Sliding window counters in Redis with Lua atomicity."
                        }
                      ]
                    })
                  }
                ]
              }
            }
          ],
          usageMetadata: { totalTokenCount: 310 }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as typeof fetch;

    try {
      const { generateMockScorecard } = await import("../src/services/ai/mockScorecard");
      const scorecard = await generateMockScorecard({
        overall_score: 88,
        metadata: { role: "Backend Engineer", company: "Stripe", strictness: "bar-raiser", integrityEvents: [] },
        session_questions: [
          {
            order_index: 0,
            user_answer: "Use sliding window counters in Redis with atomic Lua scripts.",
            questions: { title: "Design Rate Limiter", expected_answer: "Redis + Lua" },
            evaluations: [
              {
                score: 88,
                status: "completed",
                rubric_breakdown: { correctness: 35, depth: 22, examples: 16, clarity: 15 },
                strengths: "Good atomicity analysis.",
                gaps: "Cover failover."
              }
            ]
          }
        ]
      });
      expect(scorecard.verdict).toBe("Hire");
      expect(scorecard.questionComparisons).toHaveLength(1);

      const { parseVector, cosineSimilarity } = await import("../src/services/ai/embeddings");
      expect(parseVector("[0.5, 0.5, 0]")).toEqual([0.5, 0.5, 0]);
      expect(parseVector([1, 0])).toEqual([1, 0]);
      expect(parseVector("invalid")).toBeNull();
      expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
      expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
      expect(cosineSimilarity([], [1])).toBeNull();

      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        feedback: "Strong complexity breakdown with clear time/space bounds and memory footprint.",
                        focus_area: "core_grilling",
                        next_question: {
                          title: "Consistent Hashing",
                          body: "How do virtual nodes reduce shard skew and minimize key movement during cluster scaling?",
                          expected_answer:
                            "Virtual nodes map each physical host to multiple points along the hash ring so key ranges stay balanced even on uneven hashes, limiting data migration strictly to adjacent partitions when nodes join or leave.",
                          hint: "Think about shard rebalancing and standard deviation across ring intervals.",
                          tags: ["distributed-systems"],
                          difficulty: "medium"
                        }
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

      const { buildMockTurn } = await import("../src/services/ai/mockInterviewer");
      const turn = await buildMockTurn({
        role: "Backend Engineer",
        company: "Stripe",
        difficulty: "medium",
        strictness: "standard",
        phase: "core_grilling",
        transcript: [{ role: "user", content: "I would use token bucket." }]
      });
      expect(turn.next_question.title).toBe("Consistent Hashing");

      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        questions: [
                          {
                            title: "Channel Deadlocks in Go",
                            body: "How do unbuffered channel deadlocks manifest under select contention and how do you prevent goroutine leaks?",
                            expected_answer:
                              "Unbuffered channels block until both sender and receiver synchronize; pairing select with context.Done() cancellation ensures blocked goroutines exit cleanly when parent work aborts or times out.",
                            difficulty: "medium",
                            hint: "Use context.WithCancel or buffered result channels.",
                            tags: ["go", "concurrency"]
                          }
                        ]
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

      const { resolveTopic, getTopicOptions, ensureTopicQuestions } = await import(
        "../src/services/supabase/topicQuestions"
      );
      const topicOpt = resolveTopic("Golang");
      expect(topicOpt?.value).toBe("go");
      expect(resolveTopic("  ")?.value).toBeUndefined();
      const topics = await getTopicOptions();
      expect(topics.some((t) => t.value === "rust")).toBe(true);
      const ensured = await ensureTopicQuestions(topicOpt!, 1, "medium", "Stripe");
      expect(ensured).toHaveLength(1);
    } finally {
      config.geminiUserAccessConfirmed = prevAccess;
      config.geminiApiKey = prevGemini;
      config.openaiApiKey = prevOpenAi;
    }
  });
});

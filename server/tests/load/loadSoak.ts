import autocannon from "autocannon";
import { createHmac } from "crypto";
import { config } from "../../src/config";
import { createApp } from "../../src/app";
import { logger } from "../../src/lib/logger";
import { supabase } from "../../src/services/supabase/client";
import { resetGeminiCircuitBreaker } from "../../src/services/ai/gemini";

const DURATION_SECONDS = Number(process.env.LOAD_DURATION_SECONDS ?? 600);
const CONNECTIONS = Number(process.env.LOAD_CONNECTIONS ?? 50);
const SAMPLE_INTERVAL_MS = 30_000;
const MOCK_AI_LATENCY_MS = 2_000;

const signJwt = (userIndex: number, secret: string) => {
  const userId = `00000000-0000-4000-8000-${String(userIndex + 1).padStart(12, "0")}`;
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email: `load-${userIndex}@example.com`,
      iss: `${config.supabaseUrl.replace(/\/+$/, "")}/auth/v1`,
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 7200,
      user_metadata: { full_name: `Load User ${userIndex}` }
    })
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return { userId, token: `${header}.${payload}.${sig}` };
};

const installLoadMocks = () => {
  const originalFetch = globalThis.fetch;
  logger.level = "silent";
  config.supabaseJwtSecret = "load-test-hs256-secret-32chars-min";
  config.geminiApiKey = "load-test-gemini-key";
  config.openaiApiKey = "";
  config.aiRequestTimeoutMs = 15_000;
  resetGeminiCircuitBreaker();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("generativelanguage.googleapis.com")) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_AI_LATENCY_MS));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      score: 86,
                      rubric_breakdown: { correctness: 35, depth: 21, examples: 15, clarity: 15 },
                      strengths: "Clear algorithmic trade-offs and distributed architecture.",
                      gaps: "Could quantify backpressure queues under load.",
                      suggestions: ["Discuss circuit breakers", "State tail p99 budget", "Compare sharding keys"],
                      model_answer_hint: "Mention consistent hashing with bounded load."
                    })
                  }
                ]
              }
            }
          ],
          usageMetadata: { totalTokenCount: 240 }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const sampleQuestion = {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Design a Distributed Rate Limiter",
    body: "How would you design a low-latency distributed API rate limiter?",
    type: "system-design",
    difficulty: "medium",
    tags: ["system-design", "redis"],
    is_pro_only: false,
    is_published: true,
    expected_answer: "Token bucket in Redis with atomic Lua scripts and local fallback.",
    embedding: null,
    created_at: new Date().toISOString()
  };

  const makeQueryChain = (table: string) => {
    let targetUserId = "00000000-0000-4000-8000-000000000001";
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: () => chain,
      update: () => chain,
      upsert: () => chain,
      delete: () => chain,
      eq: (col: string, val: string) => {
        if (col === "id" && table === "profiles") targetUserId = val;
        if (col === "user_id" || col === "sessions.user_id") targetUserId = val;
        return chain;
      },
      in: () => chain,
      or: () => chain,
      contains: () => chain,
      is: () => chain,
      order: () => chain,
      range: async () => ({
        data: table === "questions_public" || table === "questions" ? [sampleQuestion] : [],
        error: null,
        count: 1
      }),
      single: async () => {
        if (table === "profiles") {
          return {
            data: {
              id: targetUserId,
              email: `${targetUserId}@example.com`,
              full_name: "Load Test User",
              avatar_url: null,
              plan: "pro",
              target_role: "Backend Engineer",
              target_companies: [],
              experience_level: "senior",
              streak_days: 3,
              longest_streak: 5,
              last_active_date: "2026-12-18",
              onboarding_complete: true,
              timezone: "UTC"
            },
            error: null
          };
        }
        if (table === "session_questions") {
          return {
            data: {
              id: "22222222-2222-4222-8222-222222222222",
              session_id: "33333333-3333-4333-8333-333333333333",
              question_id: sampleQuestion.id,
              order_index: 0,
              user_answer:
                "Use a distributed token bucket stored in Redis executed via atomic Lua script with local L1 fallback.",
              voice_transcript: null,
              code_answer: null,
              questions: sampleQuestion,
              sessions: {
                id: "33333333-3333-4333-8333-333333333333",
                user_id: targetUserId,
                mode: "practice",
                status: "active"
              }
            },
            error: null
          };
        }
        if (table === "evaluations") {
          return {
            data: {
              id: "44444444-4444-4444-8444-444444444444",
              session_question_id: "22222222-2222-4222-8222-222222222222",
              user_id: targetUserId,
              score: 86,
              status: "completed",
              rubric_breakdown: { correctness: 35, depth: 21, examples: 15, clarity: 15 },
              strengths: "Clear algorithmic trade-offs.",
              gaps: "Quantify queue depth.",
              suggestions: ["Add fallback"],
              model_answer_hint: null
            },
            error: null
          };
        }
        return { data: null, error: null };
      },
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (val: unknown) => void) => resolve({ data: [], error: null, count: 0 })
    };
    return chain;
  };

  (supabase as unknown as { from: (t: string) => unknown }).from = (table: string) => makeQueryChain(table);
  (supabase as unknown as { rpc: (fn: string, params?: Record<string, unknown>) => Promise<unknown> }).rpc = async (
    fn: string
  ) => {
    if (fn === "record_user_activity_streak") {
      return { data: [{ streak_days: 4, last_active_date: "2026-12-18" }], error: null };
    }
    if (fn === "upsert_user_skill_atomic") {
      return { data: { id: "skill-1", topic: "system-design", mastery_score: 86, attempts: 2 }, error: null };
    }
    if (fn === "check_and_increment_usage") {
      return { data: [{ allowed: true, current_count: 1, limit_value: 999 }], error: null };
    }
    return { data: null, error: null };
  };
};

async function main() {
  installLoadMocks();
  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", () => resolve());
    server.once("error", reject);
  });
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const users = Array.from({ length: CONNECTIONS }, (_, i) => signJwt(i, config.supabaseJwtSecret));
  let clientCounter = 0;

  const memorySamples: Array<{ elapsedSec: number; rssMb: number; heapUsedMb: number; heapTotalMb: number }> = [];
  const startedAt = Date.now();
  const captureMem = () => {
    const mem = process.memoryUsage();
    memorySamples.push({
      elapsedSec: Math.round((Date.now() - startedAt) / 1000),
      rssMb: Number((mem.rss / 1048576).toFixed(2)),
      heapUsedMb: Number((mem.heapUsed / 1048576).toFixed(2)),
      heapTotalMb: Number((mem.heapTotal / 1048576).toFixed(2))
    });
  };
  captureMem();
  const sampler = setInterval(captureMem, SAMPLE_INTERVAL_MS);

  try {
    const observedLatenciesMs: number[] = [];
    const statusBuckets: Record<number, number> = {};
    const result = await new Promise<autocannon.Result>((resolve, reject) => {
      const instance = autocannon(
        {
          url: baseUrl,
          connections: CONNECTIONS,
          connectionRate: 1,
          duration: DURATION_SECONDS,
          timeout: 30,
          requests: [{ method: "GET", path: "/health" }],
          setupClient: (client: { setRequests: (reqs: unknown[]) => void }) => {
            const idx = clientCounter++;
            const u = users[idx % users.length];
            const commonHeaders = {
              Authorization: `Bearer ${u.token}`,
              "X-Forwarded-For": `198.51.100.${(idx % 200) + 1}`
            };
            client.setRequests([
              { method: "GET", path: "/api/v1/auth/me", headers: commonHeaders },
              { method: "GET", path: "/api/v1/questions?page=1&limit=20", headers: commonHeaders },
              {
                method: "POST",
                path: "/api/v1/evaluate?force=true",
                headers: { ...commonHeaders, "Content-Type": "application/json" },
                body: JSON.stringify({ sessionQuestionId: "22222222-2222-4222-8222-222222222222" })
              }
            ]);
          }
        } as unknown as autocannon.Options,
        (err, res) => {
          if (err) reject(err);
          else resolve(res);
        }
      );
      instance.on("response", (_client: unknown, statusCode: number, _resBytes: number, responseTime: number) => {
        statusBuckets[statusCode] = (statusBuckets[statusCode] ?? 0) + 1;
        if (observedLatenciesMs.length < 250_000) {
          observedLatenciesMs.push(responseTime);
        }
      });
    });

    clearInterval(sampler);
    captureMem();

    observedLatenciesMs.sort((a, b) => a - b);
    const pct = (p: number) => {
      if (!observedLatenciesMs.length) return 0;
      const idx = Math.min(observedLatenciesMs.length - 1, Math.floor((p / 100) * observedLatenciesMs.length));
      return Number(observedLatenciesMs[idx].toFixed(2));
    };

    const firstHeap = memorySamples[0]?.heapUsedMb ?? 0;
    const lastHeap = memorySamples[memorySamples.length - 1]?.heapUsedMb ?? 0;
    const summary = {
      durationSec: DURATION_SECONDS,
      connections: CONNECTIONS,
      totalRequests: result.requests.total,
      reqPerSecMean: result.requests.average,
      statusCodes: {
        ...statusBuckets,
        "2xx": result["2xx"],
        "4xx": result["4xx"],
        "5xx": result["5xx"],
        non2xx: result.non2xx,
        errors: result.errors,
        timeouts: result.timeouts
      },
      latencyMs: {
        empiricalP50: pct(50),
        empiricalP95: pct(95),
        empiricalP99: pct(99),
        autocannonP50: result.latency.p50,
        autocannonP90: result.latency.p90,
        autocannonP97_5: (result.latency as { p97_5?: number; p99: number }).p97_5 ?? result.latency.p99,
        autocannonP99: result.latency.p99,
        max: result.latency.max
      },
      memorySamples,
      heapDeltaMb: Number((lastHeap - firstHeap).toFixed(2))
    };

    console.log("LOAD_SOAK_RESULT=" + JSON.stringify(summary, null, 2));
    if (result["5xx"] > 0 || result.errors > 0 || result.timeouts > 0) {
      process.exitCode = 1;
    }
  } finally {
    clearInterval(sampler);
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

void main();

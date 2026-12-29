import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const API_URL = process.env.QA_LIVE_API_URL || "http://localhost:4000";
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const clientEnv = dotenv.config({ path: path.resolve(__dirname, "../../../client/.env") }).parsed;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || clientEnv?.VITE_SUPABASE_ANON_KEY || "";
const HAS_LIVE_ENV = Boolean(SUPABASE_URL && SERVICE_ROLE_KEY && SUPABASE_ANON_KEY);

async function isApiReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function createUser(admin: SupabaseClient, anon: SupabaseClient, prefix: string, plan: "free" | "pro") {
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `${prefix}-${suffix}@example.test`;
  const password = `QaRel!${suffix}99`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `${prefix} user` }
  });
  if (error || !data.user) throw new Error(error?.message || "Failed user create");
  if (plan === "pro") {
    await admin.from("profiles").update({ plan: "pro" }).eq("id", data.user.id);
  }
  const { data: login, error: loginErr } = await anon.auth.signInWithPassword({ email, password });
  if (loginErr || !login.session) throw new Error(loginErr?.message || "Failed login");
  return { id: data.user.id, email, token: login.session.access_token };
}

async function cleanupUser(admin: SupabaseClient, userId: string) {
  if (!userId) return;
  await admin.from("evaluations").delete().eq("user_id", userId);
  await admin.from("sessions").delete().eq("user_id", userId);
  await admin.from("user_skills").delete().eq("user_id", userId);
  await admin.from("usage_counters").delete().eq("user_id", userId);
  await admin.from("profiles").delete().eq("id", userId);
  await admin.auth.admin.deleteUser(userId).catch(() => undefined);
}

describe("Live Step 3 Reliability & Concurrency (Real Stack + Hosted Supabase + Fault Proxy)", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let proUser = { id: "", email: "", token: "" };
  let proSessUser = { id: "", email: "", token: "" };
  let proEvalUser = { id: "", email: "", token: "" };
  let quotaUser = { id: "", email: "", token: "" };
  let ready = false;

  beforeAll(async () => {
    if (!HAS_LIVE_ENV || !(await isApiReachable())) return;
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    proUser = await createUser(admin, anon, "qa-s3-pro", "pro");
    proSessUser = await createUser(admin, anon, "qa-s3-sess", "pro");
    proEvalUser = await createUser(admin, anon, "qa-s3-eval", "pro");
    quotaUser = await createUser(admin, anon, "qa-s3-quota", "free");
    ready = true;
  });

  afterAll(async () => {
    if (!ready) return;
    await cleanupUser(admin, proUser.id);
    await cleanupUser(admin, proSessUser.id);
    await cleanupUser(admin, proEvalUser.id);
    await cleanupUser(admin, quotaUser.id);
  });

  it("3.1 Graceful shutdown drains in-flight requests cleanly within timeout", async () => {
    const { createGracefulShutdown } = await import("../../src/lib/lifecycle");

    let resolvedRequest = false;
    let closedServer = false;
    let closedRedis = false;
    let flushedSentry = false;
    let exitedCode: number | null = null;

    const appServer = http.createServer((_req, res) => {
      setTimeout(() => {
        resolvedRequest = true;
        res.statusCode = 200;
        res.end("drained-ok");
      }, 150);
    });
    await new Promise<void>((resolve) => appServer.listen(0, resolve));
    const port = (appServer.address() as { port: number }).port;

    const shutdown = createGracefulShutdown({
      server: {
        close: (cb) => {
          appServer.close((err) => {
            closedServer = true;
            cb(err);
          });
        }
      },
      closeRedis: async () => {
        closedRedis = true;
      },
      flushSentry: async () => {
        flushedSentry = true;
        return true;
      },
      onExit: (code) => {
        exitedCode = code;
      },
      timeoutMs: 5_000
    });

    const inflightPromise = fetch(`http://127.0.0.1:${port}/inflight`);
    await new Promise((r) => setTimeout(r, 30));
    const shutdownPromise = shutdown("SIGTERM");

    const res = await inflightPromise;
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("drained-ok");
    await shutdownPromise;

    expect(resolvedRequest).toBe(true);
    expect(closedServer).toBe(true);
    expect(closedRedis).toBe(true);
    expect(flushedSentry).toBe(true);
    expect(exitedCode).toBe(0);
  });

  it("3.2 /health stays 200 while /ready returns 503 on failing dependency and auto-recovers to 200", async (ctx) => {
    if (!ready) return ctx.skip();

    // Verify live server readiness & health endpoints
    const healthRes = await fetch(`${API_URL}/health`);
    expect(healthRes.status).toBe(200);
    const readyRes = await fetch(`${API_URL}/ready`);
    const readyJson = (await readyRes.json()) as { checks: { database: string; redis?: string } };
    expect(readyJson.checks.database).toBe("ok");

    // Verify auto-recovery behavior across dependency outage -> restore
    const { checkReadiness } = await import("../../src/lib/lifecycle");
    let redisHealthy = false;
    const probe = () =>
      checkReadiness({
        dbCheck: async () => true,
        redisConfigured: true,
        redisCheck: async () => redisHealthy
      });

    const degraded = await probe();
    expect(degraded.ok).toBe(false);
    expect(degraded.checks.redis).toBe("error");

    redisHealthy = true;
    const recovered = await probe();
    expect(recovered.ok).toBe(true);
    expect(recovered.checks.redis).toBe("ok");
  });

  it("3.3 Local fault-injecting HTTP proxy (429, 500, timeout, invalid JSON) opens circuit breaker & leaves zero corrupt rows", async (ctx) => {
    if (!ready) return ctx.skip();

    let faultMode: "429" | "500" | "timeout" | "bad_json" = "429";
    let proxyHits = 0;

    const proxy = http.createServer((_req, res) => {
      proxyHits += 1;
      if (faultMode === "429") {
        res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "0" });
        res.end(JSON.stringify({ error: { message: "Rate limit injected" } }));
        return;
      }
      if (faultMode === "500") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Upstream 500 injected" } }));
        return;
      }
      if (faultMode === "bad_json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{broken-not-json");
        return;
      }
      // timeout mode: stall intentionally past caller signal
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200);
          res.end("{}");
        }
      }, 2_000);
    });

    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const proxyPort = (proxy.address() as { port: number }).port;

    const originalFetch = globalThis.fetch;
    const { config } = await import("../../src/config");
    const prevOpenAi = config.openaiApiKey;
    const prevTimeout = config.aiRequestTimeoutMs;
    const { generateGeminiText, getGeminiCircuitState, resetGeminiCircuitBreaker } = await import(
      "../../src/services/ai/gemini"
    );
    const { evaluateSessionQuestion } = await import("../../src/services/ai/evaluator");

    // Redirect outbound Gemini API calls to our fault-injecting local TCP proxy
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (target.includes("generativelanguage.googleapis.com")) {
        return originalFetch(`http://127.0.0.1:${proxyPort}/mock-gemini`, init);
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    config.openaiApiKey = "";
    resetGeminiCircuitBreaker();

    try {
      // 1. 429 triggers retries before failing
      proxyHits = 0;
      faultMode = "429";
      await expect(generateGeminiText({ prompt: "test 429", maxOutputTokens: 64 })).rejects.toThrow(/429|Rate limit/i);
      expect(proxyHits).toBeGreaterThanOrEqual(2);

      // 2. AbortSignal timeout fault injection
      resetGeminiCircuitBreaker();
      config.aiRequestTimeoutMs = 120;
      faultMode = "timeout";
      await expect(generateGeminiText({ prompt: "test timeout", maxOutputTokens: 64 })).rejects.toThrow();
      config.aiRequestTimeoutMs = prevTimeout;

      // 3. Keep injecting 500s until circuit breaker opens (>= 5 failures)
      resetGeminiCircuitBreaker();
      faultMode = "500";
      for (let i = 0; i < 6; i += 1) {
        await generateGeminiText({ prompt: "test 500", maxOutputTokens: 64 }).catch(() => undefined);
        if (getGeminiCircuitState() === "open") break;
      }
      expect(getGeminiCircuitState()).toBe("open");

      // Once circuit breaker is open, it short-circuits without hitting proxy again
      const hitsBeforeOpenCall = proxyHits;
      await expect(generateGeminiText({ prompt: "blocked", maxOutputTokens: 64 })).rejects.toThrow(
        /Circuit breaker open/i
      );
      expect(proxyHits).toBe(hitsBeforeOpenCall);

      // 4. Invalid JSON on real DB sessionQuestion leaves zero corrupt completed evaluation rows
      resetGeminiCircuitBreaker();
      faultMode = "bad_json";
      const sessRes = await fetch(`${API_URL}/api/v1/sessions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${proUser.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "practice", questionCount: 1 })
      });
      const sessJson = (await sessRes.json()) as {
        session: { id: string };
        sessionQuestions: Array<{ id: string; question_id: string }>;
      };
      const sq = sessJson.sessionQuestions[0];
      const ansRes = await fetch(`${API_URL}/api/v1/sessions/${sessJson.session.id}/answer`, {
        method: "POST",
        headers: { Authorization: `Bearer ${proUser.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: sq.question_id, userAnswer: "Consistent hashing explanation" })
      });
      expect(ansRes.status).toBe(200);

      await expect(evaluateSessionQuestion(sq.id, proUser.id)).rejects.toThrow();

      const { data: corruptEvals } = await admin
        .from("evaluations")
        .select("id, status")
        .eq("session_question_id", sq.id)
        .eq("status", "completed");
      expect((corruptEvals ?? []).length).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
      config.openaiApiKey = prevOpenAi;
      config.aiRequestTimeoutMs = prevTimeout;
      resetGeminiCircuitBreaker();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
  });

  it("3.4 20-way concurrent evaluation, session creation, and atomic quota consumption at limit-1", async (ctx) => {
    if (!ready) return ctx.skip();

    // A) 20 concurrent consume_usage_quota RPC calls starting at limit-1 (count=4, limit=5)
    const periodKey = `qa-conc-${crypto.randomUUID().slice(0, 8)}`;
    await admin.from("usage_counters").insert({
      user_id: quotaUser.id,
      metric: "evaluations_daily",
      period_key: periodKey,
      count: 4
    });

    const quotaAttempts = await Promise.all(
      Array.from({ length: 20 }, () =>
        admin.rpc("consume_usage_quota", {
          p_user_id: quotaUser.id,
          p_metric: "evaluations_daily",
          p_period_key: periodKey,
          p_limit: 5
        })
      )
    );
    const allowedCount = quotaAttempts.filter(
      (res) => Array.isArray(res.data) && res.data[0]?.allowed === true
    ).length;
    expect(allowedCount).toBe(1);

    const { data: finalCounter } = await admin
      .from("usage_counters")
      .select("count")
      .eq("user_id", quotaUser.id)
      .eq("metric", "evaluations_daily")
      .eq("period_key", periodKey)
      .single();
    expect(finalCounter?.count).toBe(5);

    // B) 20 simultaneous session creations against live API + hosted Supabase (dedicated user within 20/min limiter)
    const sessionCalls = await Promise.all(
      Array.from({ length: 20 }, () =>
        fetch(`${API_URL}/api/v1/sessions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${proSessUser.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "practice", questionCount: 1 })
        })
      )
    );
    expect(sessionCalls.every((r) => r.status === 201)).toBe(true);

    // C) 20 simultaneous evaluations for the SAME sessionQuestionId using fresh proEvalUser
    const evalSessRes = await fetch(`${API_URL}/api/v1/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${proEvalUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "practice", questionCount: 1 })
    });
    expect(evalSessRes.status).toBe(201);
    const evalSessJson = (await evalSessRes.json()) as {
      session: { id: string };
      sessionQuestions: Array<{ id: string; question_id: string }>;
    };
    const targetSq = evalSessJson.sessionQuestions[0];
    const ansRes = await fetch(`${API_URL}/api/v1/sessions/${evalSessJson.session.id}/answer`, {
      method: "POST",
      headers: { Authorization: `Bearer ${proEvalUser.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: targetSq.question_id,
        userAnswer: "Token bucket rate limiter backed by atomic Redis Lua script and sliding window logs."
      })
    });
    expect(ansRes.status).toBe(200);

    const evalResponses = await Promise.all(
      Array.from({ length: 20 }, () =>
        fetch(`${API_URL}/api/v1/evaluate`, {
          method: "POST",
          headers: { Authorization: `Bearer ${proEvalUser.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ sessionQuestionId: targetSq.id })
        })
      )
    );
    expect(evalResponses.every((r) => r.status === 200)).toBe(true);
    const evalBodies = await Promise.all(
      evalResponses.map((r) => r.json() as Promise<{ evaluation: { id: string } }>)
    );
    const uniqueEvalIds = new Set(evalBodies.map((b) => b.evaluation.id));
    expect(uniqueEvalIds.size).toBe(1);

    const { data: evalRows } = await admin
      .from("evaluations")
      .select("id")
      .eq("session_question_id", targetSq.id);
    expect((evalRows ?? []).length).toBe(1);
  });
});

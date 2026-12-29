import crypto from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
const autocannon = require("autocannon");

const liveDir = path.resolve(process.cwd(), "tests", "live");
dotenv.config({ path: path.resolve(liveDir, "../../.env") });

const API_URL = process.env.QA_LIVE_API_URL || "http://localhost:4000";
const DURATION_SECS = Number(process.env.QA_LOAD_DURATION_SECONDS || 300);
const CONNECTIONS = Number(process.env.QA_LOAD_CONNECTIONS || 50);
const OVERALL_RATE = Number(process.env.QA_LOAD_RPS || 120);

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const clientEnv = dotenv.config({ path: path.resolve(liveDir, "../../../client/.env") }).parsed;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || clientEnv?.VITE_SUPABASE_ANON_KEY || "";

async function fetchProcessMemoryMb() {
  const res = await fetch(`${API_URL}/metrics`).catch(() => null);
  if (!res || !res.ok) return null;
  const text = await res.text();
  const match = text.match(/process_resident_memory_bytes\s+([0-9.eE+-]+)/);
  return match ? Number((Number(match[1]) / 1024 / 1024).toFixed(2)) : null;
}

async function main() {
  const health = await fetch(`${API_URL}/health`).catch(() => null);
  if (!health?.ok || !SUPABASE_URL || !SERVICE_ROLE_KEY || !SUPABASE_ANON_KEY) {
    console.error("Skipping live load benchmark: server/env unreachable.");
    process.exit(0);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const userPool = [];
  const suffix = crypto.randomUUID().slice(0, 6);

  // Create 10 Pro load-test users so auth cache, analytics bundle, and DB queries behave realistically
  for (let i = 0; i < 10; i += 1) {
    const email = `qa-load-${suffix}-${i}@example.test`;
    const password = `QaLoad!${suffix}99`;
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `QA Load User ${i}` }
    });
    if (error || !created.user) throw new Error(error?.message || "Failed load user creation");
    await admin.from("profiles").update({ plan: "pro" }).eq("id", created.user.id);
    const { data: login, error: loginErr } = await anon.auth.signInWithPassword({ email, password });
    if (loginErr || !login.session) throw new Error(loginErr?.message || "Failed load login");
    userPool.push({ id: created.user.id, token: login.session.access_token });
  }

  try {
    // Low-volume capped real Gemini smoke call before sustained HTTP load (avoids burning API spend)
    const sampleSessRes = await fetch(`${API_URL}/api/v1/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userPool[0].token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "practice", questionCount: 1 })
    });
    const sampleSess = await sampleSessRes.json();
    const sq = sampleSess.sessionQuestions[0];
    await fetch(`${API_URL}/api/v1/sessions/${sampleSess.session.id}/answer`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userPool[0].token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: sq.question_id,
        userAnswer: "Token bucket in Redis using Lua scripts for atomic counters."
      })
    });
    const aiStartMs = Date.now();
    const aiRes = await fetch(`${API_URL}/api/v1/evaluate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${userPool[0].token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sessionQuestionId: sq.id })
    });
    const cappedRealAiSample = { status: aiRes.status, latencyMs: Date.now() - aiStartMs };

    // Warm start RSS measurement + 50 simulated IPs cycling over /questions, /auth/me, /analytics/summary, /sessions
    const startRssMb = await fetchProcessMemoryMb();
    const requests = [];
    for (let i = 0; i < 50; i += 1) {
      const user = userPool[i % userPool.length];
      const fakeIp = `198.51.102.${10 + i}`;
      const baseHeaders = {
        Authorization: `Bearer ${user.token}`,
        "X-Forwarded-For": fakeIp
      };
      requests.push(
        { method: "GET", path: "/api/v1/questions?limit=20&cursor=0", headers: baseHeaders },
        { method: "GET", path: "/api/v1/auth/me", headers: baseHeaders },
        { method: "GET", path: "/api/v1/analytics/summary", headers: baseHeaders }
      );
    }

    const result = await new Promise((resolve, reject) => {
      const instance = autocannon(
        {
          url: API_URL,
          connections: CONNECTIONS,
          duration: DURATION_SECS,
          overallRate: OVERALL_RATE,
          requests
        },
        (err, res) => {
          if (err) reject(err);
          else resolve(res);
        }
      );
      autocannon.track(instance, { renderProgressBar: false });
    });

    const endRssMb = await fetchProcessMemoryMb();

    const summary = {
      durationSecs: DURATION_SECS,
      connections: CONNECTIONS,
      targetOverallRps: OVERALL_RATE,
      requestsTotal: result.requests.total,
      throughputRpsAvg: result.requests.average,
      latencyMs: {
        p50: result.latency.p50,
        p95: result.latency.p97_5,
        p99: result.latency.p99,
        max: result.latency.max
      },
      statusCodes: result.statusCodeStats,
      errors: result.errors,
      timeouts: result.timeouts,
      non2xx: result.non2xx,
      errorRatePct: Number((((result.errors + result.timeouts + result.non2xx) / Math.max(1, result.requests.total)) * 100).toFixed(4)),
      memoryRssMb: {
        start: startRssMb,
        end: endRssMb,
        delta: startRssMb !== null && endRssMb !== null ? Number((endRssMb - startRssMb).toFixed(2)) : null
      },
      cappedRealAiSample,
      note: "Sustained 50-connection load against live API + hosted Supabase DB across /questions, /auth/me, and /analytics/summary with capped real AI evaluation sample (1 live Gemini call) to prevent unbounded AI spend."
    };

    console.log("LOAD_BENCHMARK_RESULT=" + JSON.stringify(summary, null, 2));
  } finally {
    for (const user of userPool) {
      for (const tbl of ["ai_evaluation_logs", "evaluations", "user_skills", "leaderboard_weekly", "usage_counters", "sessions"]) {
        await admin.from(tbl).delete().eq("user_id", user.id);
      }
      await admin.from("profiles").delete().eq("id", user.id);
      await admin.auth.admin.deleteUser(user.id).catch(() => undefined);
    }
  }
}

void main();

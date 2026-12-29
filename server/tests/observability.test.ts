import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";

const mockRpc = vi.fn().mockResolvedValue({ data: 250, error: null });
const mockFrom = vi.fn().mockReturnValue({
  select: () => ({
    eq: (_col: string, val: string) =>
      Promise.resolve({ count: val === "pending" || val === "completed" ? 1 : 0, error: null })
  })
});

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args)
  }
}));

describe("Task 4.6: Observability, /metrics, request logger, and token cost tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("protects /metrics behind bearer token auth and exposes AI, rate-limit, and queue-depth Prometheus metrics", async () => {
    const { config } = await import("../src/config");
    const prevToken = config.metricsToken;
    config.metricsToken = "prom-secret-token";

    try {
      const { recordAiCall, recordRateLimitHit, resetMetricsForTests } = await import("../src/lib/metrics");
      resetMetricsForTests();
      recordAiCall({ provider: "gemini", status: "ok", durationMs: 320, totalTokens: 420 });
      recordAiCall({ provider: "openai", status: "error", durationMs: 1200, totalTokens: 0 });
      recordRateLimitHit("rl:evaluate:");

      const { createApp } = await import("../src/app");
      const server = createApp().listen(0);
      const port = (server.address() as { port: number }).port;

      try {
        const unauth = await fetch(`http://127.0.0.1:${port}/metrics`);
        expect(unauth.status).toBe(401);

        const wrong = await fetch(`http://127.0.0.1:${port}/metrics`, {
          headers: { Authorization: "Bearer wrong-token" }
        });
        expect(wrong.status).toBe(401);

        const ok = await fetch(`http://127.0.0.1:${port}/metrics`, {
          headers: { Authorization: "Bearer prom-secret-token" }
        });
        expect(ok.status).toBe(200);
        const body = await ok.text();
        expect(body).toContain('interviewgpt_ai_requests_total{provider="gemini",status="ok"} 1');
        expect(body).toContain('interviewgpt_ai_requests_total{provider="openai",status="error"} 1');
        expect(body).toContain('interviewgpt_ai_tokens_total{provider="gemini"} 420');
        expect(body).toContain('interviewgpt_rate_limit_hits_total{limiter="rl:evaluate:"} 1');
        expect(body).toContain('interviewgpt_jobs_queue_depth{status="pending"} 1');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      config.metricsToken = prevToken;
    }
  });

  it("attaches request-scoped child logger and persists per-user token usage to usage_counters", async () => {
    const { requestIdMiddleware } = await import("../src/lib/logger");
    const req = { headers: {} } as unknown as Request & { requestId?: string; log?: { bindings: () => Record<string, unknown> } };
    const headers: Record<string, string> = {};
    const res = {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
      }
    } as unknown as Response;

    requestIdMiddleware(req, res, () => undefined);
    expect(req.requestId).toBeTruthy();
    expect(headers["X-Request-Id"]).toBe(req.requestId);
    expect(req.log?.bindings().requestId).toBe(req.requestId);

    const { recordUserTokenUsage } = await import("../src/services/entitlements");
    await recordUserTokenUsage("user-1", "evaluations_daily", "UTC", 350);
    expect(mockRpc).toHaveBeenCalledWith(
      "record_user_token_usage",
      expect.objectContaining({ p_user_id: "user-1", p_metric: "evaluations_daily", p_tokens: 350 })
    );

    const sqlPath = path.resolve(__dirname, "../../supabase/migrations/010_token_usage_tracking.sql");
    expect(fs.existsSync(sqlPath)).toBe(true);
  });
});

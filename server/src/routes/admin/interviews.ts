import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireMfaAal2, requirePermission } from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminReadLimiter } from "../../middleware/rateLimiter";
import { isoDaysAgo, parseRangeDays } from "../../services/admin/adminHelpers";
import { supabase } from "../../services/supabase/client";

const router = Router();

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  mode: z.enum(["practice", "mock", "voice", "code", "timed_challenge"]).optional(),
  status: z.enum(["active", "completed", "abandoned"]).optional()
});

// Privacy-preserving operational overview (NO raw user answers, transcripts, or resumes).
router.get(
  "/overview",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("interviews.read"),
  asyncHandler(async (req, res) => {
    const days = parseRangeDays(req.query.range, 30);
    const sinceIso = isoDaysAgo(days);

    const [sessionsRes, evalsRes] = await Promise.all([
      supabase
        .from("sessions")
        .select("mode, status, company_filter, overall_score, started_at")
        .gte("started_at", sinceIso)
        .limit(5000),
      supabase
        .from("evaluations")
        .select("status, model_used, processing_ms, score")
        .gte("created_at", sinceIso)
        .limit(5000)
    ]);

    if (sessionsRes.error) throw new ApiError(500, "Failed to load interview metrics", sessionsRes.error);
    if (evalsRes.error) throw new ApiError(500, "Failed to load evaluation metrics", evalsRes.error);

    const sessions = (sessionsRes.data ?? []) as Array<{
      mode: string;
      status: string;
      company_filter: string | null;
      overall_score: number | null;
    }>;
    const evals = (evalsRes.data ?? []) as Array<{
      status: string;
      model_used: string;
      processing_ms: number | null;
      score: number | null;
    }>;

    const byCompany = new Map<string, number>();
    const byMode = new Map<string, number>();
    for (const s of sessions) {
      byMode.set(s.mode, (byMode.get(s.mode) ?? 0) + 1);
      if (s.company_filter) byCompany.set(s.company_filter, (byCompany.get(s.company_filter) ?? 0) + 1);
    }

    const latencies = evals.map((e) => Number(e.processing_ms ?? 0)).filter((ms) => ms > 0);
    const avgProcessingMs = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;

    return res.json({
      range: `${days}d`,
      totalSessions: sessions.length,
      completedSessions: sessions.filter((s) => s.status === "completed").length,
      abandonedSessions: sessions.filter((s) => s.status === "abandoned").length,
      activeSessions: sessions.filter((s) => s.status === "active").length,
      totalEvaluations: evals.length,
      failedEvaluations: evals.filter((e) => e.status === "failed").length,
      avgProcessingMs,
      byMode: Array.from(byMode.entries()).map(([mode, count]) => ({ mode, count })),
      topCompanies: Array.from(byCompany.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([company, count]) => ({ company, count }))
    });
  })
);

router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("interviews.read"),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query);
    let builder = supabase
      .from("sessions")
      .select(
        "id, user_id, mode, status, company_filter, difficulty_filter, overall_score, started_at, completed_at",
        {
          count: "exact"
        }
      )
      .order("started_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.mode) builder = builder.eq("mode", query.mode);
    if (query.status) builder = builder.eq("status", query.status);

    const { data, error, count } = await builder;
    if (error) throw new ApiError(500, "Failed to load sessions", error);

    return res.json({
      items: data ?? [],
      total: count ?? 0,
      limit: query.limit,
      offset: query.offset
    });
  })
);

export default router;

import { Router } from "express";
import { requireAdmin, requireMfaAal2, requirePermission } from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { asyncHandler } from "../../middleware/errorHandler";
import { adminReadLimiter } from "../../middleware/rateLimiter";
import { isoDaysAgo, isMissingRelationError, parseRangeDays } from "../../services/admin/adminHelpers";
import { getPlatformSettings } from "../../services/admin/platformSettings";
import { pingRedis } from "../../services/redis/cache";
import { supabase } from "../../services/supabase/client";
import { config } from "../../config";

const router = Router();

let cachedOverview: { key: string; data: unknown; expiresAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

router.get(
  "/overview",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("dashboard.read"),
  asyncHandler(async (req, res) => {
    const days = parseRangeDays(req.query.range, 30);
    const cacheKey = `${days}d`;
    if (cachedOverview && cachedOverview.key === cacheKey && Date.now() < cachedOverview.expiresAt) {
      return res.json(cachedOverview.data);
    }

    const sinceIso = isoDaysAgo(days);
    const dauIso = isoDaysAgo(1);
    const wauIso = isoDaysAgo(7);
    const mauIso = isoDaysAgo(30);

    const [
      totalUsersRes,
      newUsersRes,
      freeUsersRes,
      proUsersRes,
      pastDueRes,
      suspendedRes,
      dauRes,
      wauRes,
      mauRes,
      totalMocksRes,
      completedMocksRes,
      failedEvalsRes,
      totalEvalsRes,
      failedJobsRes,
      settings,
      redisOk
    ] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", sinceIso),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("plan", "free"),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .in("plan", ["pro", "enterprise"]),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("billing_past_due", true),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("account_status", "suspended"),
      supabase.from("sessions").select("user_id").gte("started_at", dauIso).limit(5000),
      supabase.from("sessions").select("user_id").gte("started_at", wauIso).limit(5000),
      supabase.from("sessions").select("user_id").gte("started_at", mauIso).limit(5000),
      supabase.from("sessions").select("id", { count: "exact", head: true }).eq("mode", "mock"),
      supabase
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("mode", "mock")
        .eq("status", "completed"),
      supabase.from("evaluations").select("id", { count: "exact", head: true }).eq("status", "failed"),
      supabase.from("evaluations").select("id", { count: "exact", head: true }),
      supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "failed"),
      getPlatformSettings(),
      config.redisUrl ? pingRedis() : Promise.resolve(false)
    ]);

    const distinctCount = (rows: unknown) =>
      new Set(
        (Array.isArray(rows) ? rows : []).map((r) => (r as { user_id?: string }).user_id).filter(Boolean)
      ).size;

    // Optional Stage 4 tables (honestly report unavailable until migration 021 is applied)
    const [aiRes, txRes, recurringRes] = await Promise.all([
      supabase
        .from("ai_usage_events")
        .select("provider, status, total_tokens, estimated_cost_usd, is_fallback")
        .gte("created_at", sinceIso)
        .limit(5000),
      supabase
        .from("stripe_transactions_mirror")
        .select("amount_minor, currency, status, occurred_at")
        .gte("occurred_at", sinceIso)
        .limit(5000),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("plan", "pro")
        .or("stripe_subscription_id.not.is.null,razorpay_subscription_id.not.is.null")
    ]);

    const aiAvailable = !aiRes.error || !isMissingRelationError(aiRes.error);
    let aiStats: Record<string, unknown> = { available: false, reason: "migration_021_pending" };
    if (aiAvailable && !aiRes.error) {
      const rows = (aiRes.data ?? []) as Array<{
        provider: string;
        status: string;
        total_tokens: number;
        estimated_cost_usd: number;
        is_fallback: boolean;
      }>;
      aiStats = {
        available: true,
        totalRequests: rows.length,
        groqRequests: rows.filter((r) => r.provider === "groq").length,
        geminiRequests: rows.filter((r) => r.provider === "gemini").length,
        openaiRequests: rows.filter((r) => r.provider === "openai").length,
        fallbackRequests: rows.filter((r) => r.is_fallback).length,
        failedRequests: rows.filter((r) => r.status !== "ok").length,
        totalTokens: rows.reduce((s, r) => s + Number(r.total_tokens ?? 0), 0),
        estimatedCostUsd: Number(rows.reduce((s, r) => s + Number(r.estimated_cost_usd ?? 0), 0).toFixed(4))
      };
    }

    const txAvailable = !txRes.error || !isMissingRelationError(txRes.error);
    let revenueStats: Record<string, unknown> = { available: false, reason: "migration_021_pending" };
    if (txAvailable && !txRes.error) {
      const rows = (txRes.data ?? []) as Array<{
        amount_minor: number;
        currency: string;
        status: string;
      }>;
      const paidMinor = rows
        .filter((r) => r.status === "paid")
        .reduce((s, r) => s + Number(r.amount_minor ?? 0), 0);
      const failedMinor = rows
        .filter((r) => r.status === "failed")
        .reduce((s, r) => s + Number(r.amount_minor ?? 0), 0);
      revenueStats = {
        available: true,
        currency: rows[0]?.currency ?? "inr",
        collectedMinor: paidMinor,
        failedMinor,
        paidCount: rows.filter((r) => r.status === "paid").length,
        failedCount: rows.filter((r) => r.status === "failed").length,
        mrrEstimateInr: (recurringRes.count ?? 0) * 499
      };
    }

    const payload = {
      range: `${days}d`,
      generatedAt: new Date().toISOString(),
      users: {
        total: totalUsersRes.count ?? 0,
        newRegistrations: newUsersRes.count ?? 0,
        dau: distinctCount(dauRes.data),
        wau: distinctCount(wauRes.data),
        mau: distinctCount(mauRes.data),
        free: freeUsersRes.count ?? 0,
        pro: proUsersRes.count ?? 0,
        suspended: suspendedRes.error ? null : (suspendedRes.count ?? 0)
      },
      subscriptions: {
        activePaid: proUsersRes.count ?? 0,
        pastDue: pastDueRes.count ?? 0,
        free: freeUsersRes.count ?? 0
      },
      revenue: revenueStats,
      ai: aiStats,
      interviews: {
        totalMocks: totalMocksRes.count ?? 0,
        completedMocks: completedMocksRes.count ?? 0,
        totalEvaluations: totalEvalsRes.count ?? 0,
        failedEvaluations: failedEvalsRes.count ?? 0
      },
      health: {
        database: totalUsersRes.error ? "unavailable" : "healthy",
        redis: !config.redisUrl ? "unconfigured" : redisOk ? "healthy" : "degraded",
        emailEnabled: config.emailEnabled,
        aiEmergencyStop: settings.aiEmergencyStop,
        maintenanceMode: settings.maintenanceMode,
        failedJobs: failedJobsRes.count ?? 0
      }
    };

    cachedOverview = { key: cacheKey, data: payload, expiresAt: Date.now() + CACHE_TTL_MS };
    return res.json(payload);
  })
);

router.get(
  "/charts",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("dashboard.read"),
  asyncHandler(async (req, res) => {
    const days = parseRangeDays(req.query.range, 30);
    const sinceIso = isoDaysAgo(days);

    const [usersRes, sessionsRes, aiRes] = await Promise.all([
      supabase.from("profiles").select("created_at").gte("created_at", sinceIso).limit(5000),
      supabase.from("sessions").select("started_at, status").gte("started_at", sinceIso).limit(5000),
      supabase
        .from("ai_usage_events")
        .select("created_at, total_tokens, estimated_cost_usd")
        .gte("created_at", sinceIso)
        .limit(5000),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("plan", "pro")
        .or("stripe_subscription_id.not.is.null,razorpay_subscription_id.not.is.null")
    ]);

    const buckets = new Map<
      string,
      {
        date: string;
        signups: number;
        sessions: number;
        completed: number;
        aiRequests: number;
        aiTokens: number;
      }
    >();

    const ensureBucket = (iso: string) => {
      const date = iso.slice(0, 10);
      let b = buckets.get(date);
      if (!b) {
        b = { date, signups: 0, sessions: 0, completed: 0, aiRequests: 0, aiTokens: 0 };
        buckets.set(date, b);
      }
      return b;
    };

    for (const u of (usersRes.data ?? []) as Array<{ created_at: string }>) {
      if (u.created_at) ensureBucket(u.created_at).signups += 1;
    }
    for (const s of (sessionsRes.data ?? []) as Array<{ started_at: string; status: string }>) {
      if (s.started_at) {
        const b = ensureBucket(s.started_at);
        b.sessions += 1;
        if (s.status === "completed") b.completed += 1;
      }
    }
    if (!aiRes.error) {
      for (const a of (aiRes.data ?? []) as Array<{ created_at: string; total_tokens: number }>) {
        if (a.created_at) {
          const b = ensureBucket(a.created_at);
          b.aiRequests += 1;
          b.aiTokens += Number(a.total_tokens ?? 0);
        }
      }
    }

    const series = Array.from(buckets.values()).sort((a, b) => a.date.localeCompare(b.date));
    return res.json({
      range: `${days}d`,
      series,
      aiTelemetryAvailable: !aiRes.error || !isMissingRelationError(aiRes.error)
    });
  })
);

export default router;

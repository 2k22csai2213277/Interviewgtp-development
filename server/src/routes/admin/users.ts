import { Router } from "express";
import { z } from "zod";
import {
  requireAdmin,
  requireAdminContext,
  requireMfaAal2,
  requirePermission
} from "../../middleware/adminAuthMiddleware";
import { authMiddleware, invalidateAuthCache } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminMutationLimiter, adminReadLimiter } from "../../middleware/rateLimiter";
import { assertNotMissingSchema, isMissingRelationError } from "../../services/admin/adminHelpers";
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { dailyPeriodKey, monthlyPeriodKey } from "../../services/entitlements";
import { supabase } from "../../services/supabase/client";

const router = Router();

const uuidSchema = z.string().uuid("Invalid user ID");
const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  q: z.string().trim().max(120).optional(),
  plan: z.enum(["free", "pro", "enterprise"]).optional(),
  status: z.enum(["active", "suspended", "restricted"]).optional()
});

const reasonSchema = z.object({
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const quotaResetSchema = z.object({
  metric: z.enum(["evaluations_daily", "mock_sessions_monthly"]),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const quotaOverrideSchema = z.object({
  metric: z.enum(["evaluations_daily", "mock_sessions_monthly", "max_resumes"]),
  limitValue: z.coerce.number().int().min(0).max(100_000),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("users.read"),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query);
    let builder = supabase
      .from("profiles")
      .select(
        "id, email, full_name, plan, account_status, billing_past_due, streak_days, last_active_date, last_seen_at, created_at",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.plan) builder = builder.eq("plan", query.plan);
    if (query.status) builder = builder.eq("account_status", query.status);
    if (query.q) {
      const safeQ = query.q.replace(/[%_,]/g, "");
      builder = builder.or(`email.ilike.%${safeQ}%,full_name.ilike.%${safeQ}%`);
    }

    const { data, error, count } = await builder;
    if (error) {
      throw new ApiError(500, "Failed to load users", error);
    }

    return res.json({
      items: data ?? [],
      total: count ?? 0,
      limit: query.limit,
      offset: query.offset
    });
  })
);

router.get(
  "/:id",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("users.read"),
  asyncHandler(async (req, res) => {
    const userId = uuidSchema.parse(req.params.id);
    const dayKey = dailyPeriodKey("UTC");
    const monthKey = monthlyPeriodKey("UTC");

    const [profileRes, countersRes, sessionsRes, resumesRes, promoRes, overridesRes] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, email, full_name, plan, account_status, account_status_reason, account_status_updated_at, billing_past_due, stripe_customer_id, stripe_subscription_id, streak_days, last_active_date, last_seen_at, deletion_requested_at, leaderboard_opt_in, leaderboard_display_name, created_at"
        )
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("usage_counters")
        .select("metric, period_key, count, tokens_used")
        .eq("user_id", userId)
        .in("period_key", [dayKey, monthKey]),
      supabase
        .from("sessions")
        .select("id, mode, status, overall_score, company_filter, started_at, completed_at")
        .eq("user_id", userId)
        .order("started_at", { ascending: false })
        .limit(20),
      supabase
        .from("resumes")
        .select("id, file_name, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("promotional_access")
        .select("id, granted_plan, starts_at, expires_at, status, reason, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("user_quota_overrides")
        .select("id, metric, limit_value, expires_at, reason, created_at")
        .eq("user_id", userId)
    ]);

    if (profileRes.error) {
      throw new ApiError(500, "Failed to load user profile", profileRes.error);
    }
    if (!profileRes.data) {
      throw new ApiError(404, "User not found");
    }

    return res.json({
      profile: profileRes.data,
      usageCounters: countersRes.data ?? [],
      recentSessions: sessionsRes.data ?? [],
      resumesMeta: resumesRes.data ?? [],
      promotionalAccess:
        promoRes.error && isMissingRelationError(promoRes.error) ? [] : (promoRes.data ?? []),
      quotaOverrides:
        overridesRes.error && isMissingRelationError(overridesRes.error) ? [] : (overridesRes.data ?? [])
    });
  })
);

const applyAccountStatus = (nextStatus: "active" | "suspended" | "restricted") =>
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const userId = uuidSchema.parse(req.params.id);
    const body = reasonSchema.parse(req.body);

    if (userId === actor.userId && nextStatus !== "active") {
      throw new ApiError(400, "You cannot suspend or restrict your own administrator account.");
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("profiles")
      .select("id, account_status, account_status_reason")
      .eq("id", userId)
      .maybeSingle();

    if (fetchErr) throw new ApiError(500, "Failed to load user status", fetchErr);
    if (!existing) throw new ApiError(404, "User not found");

    const prev = existing as { account_status?: string; account_status_reason?: string | null };
    const { error: updateErr } = await supabase
      .from("profiles")
      .update({
        account_status: nextStatus,
        account_status_reason: nextStatus === "active" ? null : body.reason,
        account_status_updated_at: new Date().toISOString()
      })
      .eq("id", userId);

    if (updateErr) throw new ApiError(500, "Failed to update account status", updateErr);

    invalidateAuthCache(undefined, userId);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: `user.${nextStatus}`,
      targetResource: "profiles",
      targetId: userId,
      reason: body.reason,
      previousValues: { accountStatus: prev.account_status ?? "active", reason: prev.account_status_reason },
      newValues: { accountStatus: nextStatus, reason: nextStatus === "active" ? null : body.reason },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, userId, accountStatus: nextStatus });
  });

router.post(
  "/:id/suspend",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("users.write"),
  applyAccountStatus("suspended")
);

router.post(
  "/:id/restrict",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("users.write"),
  applyAccountStatus("restricted")
);

router.post(
  "/:id/reactivate",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("users.write"),
  applyAccountStatus("active")
);

router.post(
  "/:id/quota-reset",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("quotas.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const userId = uuidSchema.parse(req.params.id);
    const body = quotaResetSchema.parse(req.body);
    const periodKey = body.metric === "evaluations_daily" ? dailyPeriodKey("UTC") : monthlyPeriodKey("UTC");

    const { data: prev } = await supabase
      .from("usage_counters")
      .select("count")
      .eq("user_id", userId)
      .eq("metric", body.metric)
      .eq("period_key", periodKey)
      .maybeSingle();

    const { error } = await supabase
      .from("usage_counters")
      .upsert(
        { user_id: userId, metric: body.metric, period_key: periodKey, count: 0 },
        { onConflict: "user_id,metric,period_key" }
      );
    if (error) throw new ApiError(500, "Failed to reset usage quota", error);

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "user.quota_reset",
      targetResource: "usage_counters",
      targetId: userId,
      reason: body.reason,
      previousValues: {
        metric: body.metric,
        periodKey,
        count: (prev as { count?: number } | null)?.count ?? 0
      },
      newValues: { metric: body.metric, periodKey, count: 0 },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, userId, metric: body.metric, periodKey, count: 0 });
  })
);

router.post(
  "/:id/quota-override",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("quotas.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const userId = uuidSchema.parse(req.params.id);
    const body = quotaOverrideSchema.parse(req.body);

    const { error } = await supabase.from("user_quota_overrides").upsert(
      {
        user_id: userId,
        metric: body.metric,
        limit_value: body.limitValue,
        expires_at: body.expiresAt ?? null,
        reason: body.reason,
        created_by: actor.userId,
        updated_at: new Date().toISOString()
      },
      { onConflict: "user_id,metric" }
    );
    if (error) assertNotMissingSchema(error, "user quota overrides");

    invalidateAuthCache(undefined, userId);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "user.quota_override",
      targetResource: "user_quota_overrides",
      targetId: userId,
      reason: body.reason,
      previousValues: null,
      newValues: { metric: body.metric, limitValue: body.limitValue, expiresAt: body.expiresAt ?? null },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, userId, metric: body.metric, limitValue: body.limitValue });
  })
);

export default router;

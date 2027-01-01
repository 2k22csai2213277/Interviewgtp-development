import { ApiError } from "../middleware/errorHandler";
import { supabase } from "./supabase/client";
import { formatDateInTimeZone } from "../lib/timezone";
import { getPlatformSettings, type PlanEntitlementLimits } from "./admin/platformSettings";
import type { AuthUser, Profile } from "../types";

export const PLAN_ENTITLEMENTS = {
  free: {
    evaluationsPerDay: 5,
    mocksPerMonth: 1,
    maxResumes: 1,
    canAccessPremiumQuestions: false
  },
  pro: {
    evaluationsPerDay: 200,
    mocksPerMonth: 50,
    maxResumes: 20,
    canAccessPremiumQuestions: true
  },
  enterprise: {
    evaluationsPerDay: 1000,
    mocksPerMonth: 500,
    maxResumes: 100,
    canAccessPremiumQuestions: true
  }
} as const;

export type PlanTier = keyof typeof PLAN_ENTITLEMENTS;

export const getEntitlementsForPlan = (plan?: string | null) => {
  if (plan === "pro") return PLAN_ENTITLEMENTS.pro;
  if (plan === "enterprise") return PLAN_ENTITLEMENTS.enterprise;
  return PLAN_ENTITLEMENTS.free;
};

/**
 * Single authoritative runtime entitlement resolver:
 * 1. Base plan from profiles.plan (Stripe-verified paid billing)
 * 2. Active promotional_access grant (separate table, never mutates Stripe columns)
 * 3. Platform-wide limits from platform_settings (fallback: PLAN_ENTITLEMENTS)
 * 4. Active user_quota_overrides (per-metric)
 */
export const resolveEffectiveEntitlements = async (
  user: Pick<AuthUser, "id" | "profile">
): Promise<{ effectivePlan: PlanTier; entitlements: PlanEntitlementLimits; hasPromo: boolean }> => {
  let effectivePlan: PlanTier =
    user.profile.plan === "enterprise" ? "enterprise" : user.profile.plan === "pro" ? "pro" : "free";
  let hasPromo = false;

  const settings = await getPlatformSettings();
  const nowIso = new Date().toISOString();

  try {
    const promoRes = await supabase
      .from("promotional_access")
      .select("granted_plan, expires_at, status")
      .eq("user_id", user.id)
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .order("expires_at", { ascending: false })
      .limit(1);

    const promo = Array.isArray(promoRes.data)
      ? (promoRes.data[0] as { granted_plan?: string } | undefined)
      : undefined;
    if (promo?.granted_plan === "enterprise") {
      effectivePlan = "enterprise";
      hasPromo = true;
    } else if (promo?.granted_plan === "pro" && effectivePlan === "free") {
      effectivePlan = "pro";
      hasPromo = true;
    }
  } catch {
    // Gracefully fall back if migration 021 is not yet applied.
  }

  const base: PlanEntitlementLimits =
    effectivePlan === "enterprise"
      ? { ...PLAN_ENTITLEMENTS.enterprise }
      : effectivePlan === "pro"
        ? { ...settings.planLimitsPro }
        : { ...settings.planLimitsFree };

  try {
    const ovRes = await supabase
      .from("user_quota_overrides")
      .select("metric, limit_value, expires_at")
      .eq("user_id", user.id);

    for (const row of (ovRes.data ?? []) as Array<{
      metric: string;
      limit_value: number;
      expires_at: string | null;
    }>) {
      if (row.expires_at && row.expires_at <= nowIso) continue;
      if (row.metric === "evaluations_daily") base.evaluationsPerDay = row.limit_value;
      if (row.metric === "mock_sessions_monthly") base.mocksPerMonth = row.limit_value;
      if (row.metric === "max_resumes") base.maxResumes = row.limit_value;
    }
  } catch {
    // Gracefully fall back if migration 021 is not yet applied.
  }

  return { effectivePlan, entitlements: base, hasPromo };
};

// Quotas and token billing periods always roll over in UTC so client-controlled
// profile timezones cannot be rotated to mint extra daily or monthly allowances.
export const dailyPeriodKey = (_timeZone?: string | null, now = new Date()) =>
  formatDateInTimeZone(now, "UTC");

export const monthlyPeriodKey = (_timeZone?: string | null, now = new Date()) =>
  dailyPeriodKey(undefined, now).slice(0, 7);

const quotaStatusCode = (plan?: string | null) => (plan === "free" ? 402 : 429);

const consumeQuota = async (
  user: Pick<AuthUser, "id" | "profile">,
  metric: "evaluations_daily" | "mock_sessions_monthly",
  periodKey: string,
  limit: number,
  freeMessage: string,
  proMessage: string
) => {
  const { data, error } = await supabase.rpc("consume_usage_quota", {
    p_user_id: user.id,
    p_metric: metric,
    p_period_key: periodKey,
    p_limit: limit
  });

  if (error) {
    throw new ApiError(500, "Failed to verify usage entitlement", error);
  }

  const row = (Array.isArray(data) ? data[0] : data) as { allowed?: boolean; current_count?: number } | null;
  if (row && row.allowed === false) {
    const plan = user.profile.plan ?? "free";
    throw new ApiError(quotaStatusCode(plan), plan === "free" ? freeMessage : proMessage, {
      code: plan === "free" ? "PLAN_UPGRADE_REQUIRED" : "PLAN_RATE_CAP_REACHED",
      metric,
      limit,
      current: row.current_count ?? limit
    });
  }
};

export const consumeEvaluationQuota = async (user: Pick<AuthUser, "id" | "profile">) => {
  const { entitlements, effectivePlan } = await resolveEffectiveEntitlements(user);
  await consumeQuota(
    { id: user.id, profile: { ...user.profile, plan: effectivePlan } },
    "evaluations_daily",
    dailyPeriodKey("UTC"),
    entitlements.evaluationsPerDay,
    `Free plan daily evaluation limit (${entitlements.evaluationsPerDay}/day) reached. Upgrade to Pro for higher limits.`,
    `Daily evaluation capacity (${entitlements.evaluationsPerDay}/day) reached.`
  );
};

export const refundEvaluationQuota = async (user: Pick<AuthUser, "id" | "profile">) => {
  try {
    await supabase.rpc("refund_usage_quota", {
      p_user_id: user.id,
      p_metric: "evaluations_daily",
      p_period_key: dailyPeriodKey("UTC")
    });
  } catch {
    // Refund is best-effort and must not mask the underlying evaluation error.
  }
};

export const consumeMockSessionQuota = async (user: Pick<AuthUser, "id" | "profile">) => {
  const { entitlements, effectivePlan } = await resolveEffectiveEntitlements(user);
  await consumeQuota(
    { id: user.id, profile: { ...user.profile, plan: effectivePlan } },
    "mock_sessions_monthly",
    monthlyPeriodKey("UTC"),
    entitlements.mocksPerMonth,
    `Free plan monthly mock interview limit (${entitlements.mocksPerMonth}/month) reached. Upgrade to Pro to continue.`,
    `Monthly mock interview capacity (${entitlements.mocksPerMonth}/month) reached.`
  );
};

export const refundMockSessionQuota = async (user: Pick<AuthUser, "id" | "profile">) => {
  try {
    await supabase.rpc("refund_usage_quota", {
      p_user_id: user.id,
      p_metric: "mock_sessions_monthly",
      p_period_key: monthlyPeriodKey("UTC")
    });
  } catch {
    // Refund is best-effort and must not mask the underlying mock start error.
  }
};

export const assertResumeUploadAllowed = async (user: Pick<AuthUser, "id" | "profile">) => {
  const { entitlements, effectivePlan } = await resolveEffectiveEntitlements(user);
  const { count, error } = await supabase
    .from("resumes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (error) {
    throw new ApiError(500, "Failed to verify resume quota", error);
  }

  if ((count ?? 0) >= entitlements.maxResumes) {
    throw new ApiError(
      quotaStatusCode(effectivePlan),
      effectivePlan === "free"
        ? `Free plan resume limit (${entitlements.maxResumes}) reached. Delete an existing resume or upgrade to Pro.`
        : `Resume storage limit (${entitlements.maxResumes}) reached. Delete an unused resume to upload another.`
    );
  }
};

export const assertQuestionAccessAllowed = (
  profile: Pick<Profile, "plan">,
  question: { is_premium?: boolean | null }
) => {
  const entitlements = getEntitlementsForPlan(profile.plan);
  if (question.is_premium && !entitlements.canAccessPremiumQuestions) {
    throw new ApiError(402, "Pro plan required to access premium interview questions.");
  }
};

export const recordUserTokenUsage = async (
  userId: string,
  metric: "evaluations_daily" | "mock_sessions_monthly",
  _timeZone: string | null | undefined,
  tokens: number
) => {
  const safeTokens = Math.max(0, Math.floor(tokens));
  if (!safeTokens) return;

  const periodKey = metric === "evaluations_daily" ? dailyPeriodKey("UTC") : monthlyPeriodKey("UTC");
  try {
    await supabase.rpc("record_user_token_usage", {
      p_user_id: userId,
      p_metric: metric,
      p_period_key: periodKey,
      p_tokens: safeTokens
    });
  } catch {
    // Telemetry token recording is best-effort and must never fail user requests.
  }
};

export const getUserUsageSummary = async (user: Pick<AuthUser, "id" | "profile">) => {
  const entitlements = getEntitlementsForPlan(user.profile.plan);
  const dayKey = dailyPeriodKey("UTC");
  const monthKey = monthlyPeriodKey("UTC");

  const [countersRes, resumesRes] = await Promise.all([
    supabase
      .from("usage_counters")
      .select("metric, period_key, count")
      .eq("user_id", user.id)
      .in("period_key", [dayKey, monthKey]),
    supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id)
  ]);

  const rows = Array.isArray(countersRes.data)
    ? (countersRes.data as Array<{ metric: string; period_key: string; count: number }>)
    : [];

  const evaluationsToday =
    rows.find((r) => r.metric === "evaluations_daily" && r.period_key === dayKey)?.count ?? 0;
  const mocksThisMonth =
    rows.find((r) => r.metric === "mock_sessions_monthly" && r.period_key === monthKey)?.count ?? 0;

  return {
    plan: user.profile.plan ?? "free",
    entitlements,
    usage: {
      evaluationsToday,
      evaluationsLimit: entitlements.evaluationsPerDay,
      mocksThisMonth,
      mocksLimit: entitlements.mocksPerMonth,
      resumesCount: resumesRes.count ?? 0,
      resumesLimit: entitlements.maxResumes
    }
  };
};

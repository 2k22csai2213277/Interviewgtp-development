import { Router } from "express";
import { z } from "zod";
import { config } from "../../config";
import {
  requireAdmin,
  requireAdminContext,
  requireMfaAal2,
  requirePermission
} from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminMutationLimiter, adminReadLimiter } from "../../middleware/rateLimiter";
import {
  assertNotMissingSchema,
  isoDaysAgo,
  isMissingRelationError,
  parseRangeDays
} from "../../services/admin/adminHelpers";
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { getPlatformSettings, upsertPlatformSetting } from "../../services/admin/platformSettings";
import { getGeminiCircuitState } from "../../services/ai/gemini";
import { supabase } from "../../services/supabase/client";

const router = Router();

const updateAiSettingsSchema = z.object({
  aiEmergencyStop: z.boolean().optional(),
  groqEnabled: z.boolean().optional(),
  geminiEnabled: z.boolean().optional(),
  openaiFallbackEnabled: z.boolean().optional(),
  dailyAiBudgetUsd: z.coerce.number().min(0).max(10_000).optional(),
  monthlyAiBudgetUsd: z.coerce.number().min(0).max(100_000).optional(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

router.get(
  "/usage",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("ai.read"),
  asyncHandler(async (req, res) => {
    const days = parseRangeDays(req.query.range, 30);
    const sinceIso = isoDaysAgo(days);

    const { data, error } = await supabase
      .from("ai_usage_events")
      .select(
        "provider, model, feature, status, is_fallback, total_tokens, estimated_cost_usd, duration_ms, created_at"
      )
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(5000);

    if (error) {
      if (isMissingRelationError(error)) {
        return res.json({ available: false, reason: "migration_021_pending", range: `${days}d` });
      }
      throw new ApiError(500, "Failed to load AI usage events", error);
    }

    const rows = (data ?? []) as Array<{
      provider: string;
      status: string;
      is_fallback: boolean;
      total_tokens: number;
      estimated_cost_usd: number;
      duration_ms: number;
    }>;

    const totalRequests = rows.length;
    const avgLatencyMs = totalRequests
      ? Math.round(rows.reduce((s, r) => s + Number(r.duration_ms ?? 0), 0) / totalRequests)
      : 0;

    return res.json({
      available: true,
      range: `${days}d`,
      totalRequests,
      groqRequests: rows.filter((r) => r.provider === "groq").length,
      geminiRequests: rows.filter((r) => r.provider === "gemini").length,
      openaiRequests: rows.filter((r) => r.provider === "openai").length,
      fallbackRequests: rows.filter((r) => r.is_fallback).length,
      failedRequests: rows.filter((r) => r.status !== "ok").length,
      totalTokens: rows.reduce((s, r) => s + Number(r.total_tokens ?? 0), 0),
      estimatedCostUsd: Number(rows.reduce((s, r) => s + Number(r.estimated_cost_usd ?? 0), 0).toFixed(4)),
      avgLatencyMs
    });
  })
);

router.get(
  "/settings",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("ai.read"),
  asyncHandler(async (_req, res) => {
    const settings = await getPlatformSettings(true);
    return res.json({
      aiEmergencyStop: settings.aiEmergencyStop,
      groqEnabled: settings.groqEnabled,
      geminiEnabled: settings.geminiEnabled,
      openaiFallbackEnabled: settings.openaiFallbackEnabled,
      dailyAiBudgetUsd: settings.dailyAiBudgetUsd,
      monthlyAiBudgetUsd: settings.monthlyAiBudgetUsd,
      source: settings.source,
      providers: {
        geminiCandidateAccess: config.geminiUserAccessConfirmed,
        groqConfigured: Boolean(config.groqApiKey),
        geminiConfigured: Boolean(config.geminiApiKey),
        geminiModel: config.geminiModel,
        geminiCircuitState: getGeminiCircuitState(),
        openaiConfigured: Boolean(config.openaiApiKey),
        openaiModel: config.openaiModel
      }
    });
  })
);

router.patch(
  "/settings",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("ai.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const body = updateAiSettingsSchema.parse(req.body);
    const prev = await getPlatformSettings(true);

    const updates: Array<[string, unknown]> = [];
    if (body.aiEmergencyStop !== undefined) updates.push(["ai_emergency_stop", body.aiEmergencyStop]);
    if (body.groqEnabled !== undefined) updates.push(["groq_enabled", body.groqEnabled]);
    if (body.geminiEnabled !== undefined) updates.push(["gemini_enabled", body.geminiEnabled]);
    if (body.openaiFallbackEnabled !== undefined) {
      updates.push(["openai_fallback_enabled", body.openaiFallbackEnabled]);
    }
    if (body.dailyAiBudgetUsd !== undefined) updates.push(["daily_ai_budget_usd", body.dailyAiBudgetUsd]);
    if (body.monthlyAiBudgetUsd !== undefined) {
      updates.push(["monthly_ai_budget_usd", body.monthlyAiBudgetUsd]);
    }

    try {
      for (const [k, v] of updates) {
        await upsertPlatformSetting(k, v, actor.userId);
      }
    } catch (error) {
      assertNotMissingSchema(error, "platform AI settings");
    }

    const next = await getPlatformSettings(true);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "ai.settings_update",
      targetResource: "platform_settings",
      targetId: "ai",
      reason: body.reason,
      previousValues: {
        aiEmergencyStop: prev.aiEmergencyStop,
        groqEnabled: prev.groqEnabled,
        geminiEnabled: prev.geminiEnabled,
        openaiFallbackEnabled: prev.openaiFallbackEnabled,
        dailyAiBudgetUsd: prev.dailyAiBudgetUsd,
        monthlyAiBudgetUsd: prev.monthlyAiBudgetUsd
      },
      newValues: {
        aiEmergencyStop: next.aiEmergencyStop,
        groqEnabled: next.groqEnabled,
        geminiEnabled: next.geminiEnabled,
        openaiFallbackEnabled: next.openaiFallbackEnabled,
        dailyAiBudgetUsd: next.dailyAiBudgetUsd,
        monthlyAiBudgetUsd: next.monthlyAiBudgetUsd
      },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, settings: next });
  })
);

export default router;

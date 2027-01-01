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
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { getGeminiCircuitState } from "../../services/ai/gemini";
import { pingRedis } from "../../services/redis/cache";
import { supabase } from "../../services/supabase/client";
import { verifySchemaRequirements } from "../../services/supabase/schemaCheck";

const router = Router();

router.get(
  "/health",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("system.read"),
  asyncHandler(async (_req, res) => {
    const startedAt = Date.now();
    const [dbRes, schemaRes, redisOk, lastStripeRes, jobCounts] = await Promise.all([
      supabase.from("categories").select("id").limit(1),
      verifySchemaRequirements(),
      config.redisUrl ? pingRedis() : Promise.resolve(false),
      supabase
        .from("stripe_events")
        .select("event_type, status, updated_at")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      Promise.all(
        (["pending", "processing", "completed", "failed"] as const).map(async (status) => {
          const { count } = await supabase
            .from("jobs")
            .select("id", { count: "exact", head: true })
            .eq("status", status);
          return [status, count ?? 0] as const;
        })
      )
    ]);

    const geminiCircuit = getGeminiCircuitState();

    return res.json({
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      environment: config.nodeEnv,
      services: {
        backend: "healthy",
        database: dbRes.error ? "unavailable" : "healthy",
        schema: schemaRes.ok ? "healthy" : "degraded",
        schemaMissing: schemaRes.missing,
        redis: !config.redisUrl ? "unconfigured" : redisOk ? "healthy" : "degraded",
        gemini: !config.geminiApiKey ? "unconfigured" : geminiCircuit === "open" ? "degraded" : "healthy",
        geminiCircuit,
        openai: !config.openaiApiKey ? "unconfigured" : "healthy",
        stripe: !config.stripeSecretKey ? "unconfigured" : "healthy",
        email: !config.emailEnabled ? "disabled" : config.resendApiKey ? "healthy" : "degraded",
        sentry: config.sentryDsn ? "configured" : "unconfigured"
      },
      lastStripeWebhook: lastStripeRes.data ?? null,
      jobs: Object.fromEntries(jobCounts),
      externalLinks: {
        render: "https://dashboard.render.com",
        supabase: "https://supabase.com/dashboard",
        stripe: "https://dashboard.stripe.com",
        sentry: "https://sentry.io",
        upstash: "https://console.upstash.com"
      }
    });
  })
);

router.get(
  "/jobs",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("system.read"),
  asyncHandler(async (req, res) => {
    const status = z
      .enum(["pending", "processing", "completed", "failed"])
      .optional()
      .parse(req.query.status);
    let builder = supabase
      .from("jobs")
      .select("id, queue, job_type, status, attempts, max_attempts, last_error, run_after, completed_at")
      .order("run_after", { ascending: false })
      .limit(50);

    if (status) builder = builder.eq("status", status);

    const { data, error } = await builder;
    if (error) throw new ApiError(500, "Failed to load background jobs", error);
    return res.json({ items: data ?? [] });
  })
);

router.post(
  "/jobs/:id/retry",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("system.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const jobId = z.string().uuid().parse(req.params.id);
    const body = z.object({ reason: z.string().trim().min(5).max(500) }).parse(req.body);

    const { data: prev } = await supabase
      .from("jobs")
      .select("id, job_type, status, attempts")
      .eq("id", jobId)
      .maybeSingle();
    if (!prev) throw new ApiError(404, "Job not found");

    const { error } = await supabase
      .from("jobs")
      .update({
        status: "pending",
        attempts: 0,
        last_error: null,
        locked_at: null,
        run_after: new Date().toISOString()
      })
      .eq("id", jobId);
    if (error) throw new ApiError(500, "Failed to retry background job", error);

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "system.job_retry",
      targetResource: "jobs",
      targetId: jobId,
      reason: body.reason,
      previousValues: prev,
      newValues: { status: "pending", attempts: 0 },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: jobId, status: "pending" });
  })
);

export default router;

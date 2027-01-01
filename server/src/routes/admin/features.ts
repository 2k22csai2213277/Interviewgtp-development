import { Router } from "express";
import { z } from "zod";
import {
  requireAdmin,
  requireAdminContext,
  requireMfaAal2,
  requirePermission
} from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { asyncHandler } from "../../middleware/errorHandler";
import { adminMutationLimiter, adminReadLimiter } from "../../middleware/rateLimiter";
import { assertNotMissingSchema } from "../../services/admin/adminHelpers";
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { getPlatformSettings, upsertPlatformSetting } from "../../services/admin/platformSettings";

const router = Router();

const planLimitsSchema = z.object({
  evaluationsPerDay: z.coerce.number().int().min(0).max(10_000),
  mocksPerMonth: z.coerce.number().int().min(0).max(5_000),
  maxResumes: z.coerce.number().int().min(0).max(500),
  canAccessPremiumQuestions: z.boolean()
});

const featureFlagsSchema = z.object({
  voicePractice: z.boolean(),
  companyPacks: z.boolean(),
  resumeDrills: z.boolean(),
  leaderboard: z.boolean()
});

const patchSchema = z.object({
  maintenanceMode: z.boolean().optional(),
  planLimitsFree: planLimitsSchema.optional(),
  planLimitsPro: planLimitsSchema.optional(),
  featureFlags: featureFlagsSchema.optional(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("quotas.read"),
  asyncHandler(async (_req, res) => {
    const settings = await getPlatformSettings(true);
    return res.json({
      maintenanceMode: settings.maintenanceMode,
      planLimitsFree: settings.planLimitsFree,
      planLimitsPro: settings.planLimitsPro,
      featureFlags: settings.featureFlags,
      source: settings.source
    });
  })
);

router.patch(
  "/",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("quotas.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const body = patchSchema.parse(req.body);
    const prev = await getPlatformSettings(true);

    const updates: Array<[string, unknown]> = [];
    if (body.maintenanceMode !== undefined) updates.push(["maintenance_mode", body.maintenanceMode]);
    if (body.planLimitsFree) updates.push(["plan_limits_free", body.planLimitsFree]);
    if (body.planLimitsPro) updates.push(["plan_limits_pro", body.planLimitsPro]);
    if (body.featureFlags) updates.push(["feature_flags", body.featureFlags]);

    try {
      for (const [k, v] of updates) {
        await upsertPlatformSetting(k, v, actor.userId);
      }
    } catch (error) {
      assertNotMissingSchema(error, "platform feature settings");
    }

    const next = await getPlatformSettings(true);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "features.update",
      targetResource: "platform_settings",
      targetId: "features",
      reason: body.reason,
      previousValues: {
        maintenanceMode: prev.maintenanceMode,
        planLimitsFree: prev.planLimitsFree,
        planLimitsPro: prev.planLimitsPro,
        featureFlags: prev.featureFlags
      },
      newValues: {
        maintenanceMode: next.maintenanceMode,
        planLimitsFree: next.planLimitsFree,
        planLimitsPro: next.planLimitsPro,
        featureFlags: next.featureFlags
      },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, settings: next });
  })
);

export default router;

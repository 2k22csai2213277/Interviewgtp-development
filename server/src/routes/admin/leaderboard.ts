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
import { supabase } from "../../services/supabase/client";

const router = Router();

const resetNameSchema = z.object({
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const resolveReportSchema = z.object({
  status: z.enum(["resolved", "dismissed"]),
  resolutionNote: z.string().trim().min(3).max(500)
});

// Privacy rule: admin moderation can ONLY reset/opt-out a user's display name — NEVER opt a private user IN.
router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("leaderboard.read"),
  asyncHandler(async (_req, res) => {
    const [optedInRes, reportsRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, leaderboard_opt_in, leaderboard_display_name, streak_days, last_active_date")
        .eq("leaderboard_opt_in", true)
        .order("streak_days", { ascending: false })
        .limit(100),
      supabase
        .from("leaderboard_reports")
        .select("id, profile_id, reported_name, reason, status, created_at, resolved_at")
        .order("created_at", { ascending: false })
        .limit(100)
    ]);

    if (optedInRes.error) throw new ApiError(500, "Failed to load leaderboard entries", optedInRes.error);

    return res.json({
      entries: optedInRes.data ?? [],
      reportsAvailable: !reportsRes.error || !isMissingRelationError(reportsRes.error),
      reports: reportsRes.error && isMissingRelationError(reportsRes.error) ? [] : (reportsRes.data ?? [])
    });
  })
);

router.post(
  "/:profileId/reset-name",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("leaderboard.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const profileId = z.string().uuid().parse(req.params.profileId);
    const body = resetNameSchema.parse(req.body);

    const { data: prev } = await supabase
      .from("profiles")
      .select("id, leaderboard_opt_in, leaderboard_display_name")
      .eq("id", profileId)
      .maybeSingle();
    if (!prev) throw new ApiError(404, "Profile not found");

    const row = prev as { leaderboard_opt_in: boolean; leaderboard_display_name: string | null };
    const { error } = await supabase
      .from("profiles")
      .update({ leaderboard_opt_in: false, leaderboard_display_name: null })
      .eq("id", profileId);
    if (error) throw new ApiError(500, "Failed to reset leaderboard display name", error);

    invalidateAuthCache(undefined, profileId);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "leaderboard.reset_name",
      targetResource: "profiles",
      targetId: profileId,
      reason: body.reason,
      previousValues: {
        leaderboardOptIn: row.leaderboard_opt_in,
        leaderboardDisplayName: row.leaderboard_display_name
      },
      newValues: { leaderboardOptIn: false, leaderboardDisplayName: null },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, profileId, leaderboardOptIn: false });
  })
);

router.patch(
  "/reports/:id",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("leaderboard.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const reportId = z.string().uuid().parse(req.params.id);
    const body = resolveReportSchema.parse(req.body);

    const { error } = await supabase
      .from("leaderboard_reports")
      .update({
        status: body.status,
        resolution_note: body.resolutionNote,
        resolved_by: actor.userId,
        resolved_at: new Date().toISOString()
      })
      .eq("id", reportId);
    if (error) assertNotMissingSchema(error, "leaderboard reports");

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "leaderboard.report_update",
      targetResource: "leaderboard_reports",
      targetId: reportId,
      reason: body.resolutionNote,
      previousValues: null,
      newValues: { status: body.status },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: reportId, status: body.status });
  })
);

export default router;

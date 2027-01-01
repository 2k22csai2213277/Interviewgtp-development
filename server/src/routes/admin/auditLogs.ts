import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireMfaAal2, requirePermission } from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminReadLimiter } from "../../middleware/rateLimiter";
import { supabase } from "../../services/supabase/client";

const router = Router();

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  action: z.string().trim().max(100).optional(),
  targetResource: z.string().trim().max(100).optional(),
  targetId: z.string().trim().max(120).optional(),
  adminUserId: z.string().uuid().optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional()
});

// Strictly read-only: append-only table has no POST/PATCH/DELETE endpoints.
router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("audit.read"),
  asyncHandler(async (req, res) => {
    const query = querySchema.parse(req.query);

    let builder = supabase
      .from("admin_audit_logs")
      .select(
        "id, admin_user_id, action, target_resource, target_id, reason, previous_values, new_values, request_id, created_at",
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.action) builder = builder.eq("action", query.action);
    if (query.targetResource) builder = builder.eq("target_resource", query.targetResource);
    if (query.targetId) builder = builder.eq("target_id", query.targetId);
    if (query.adminUserId) builder = builder.eq("admin_user_id", query.adminUserId);
    if (query.from) builder = builder.gte("created_at", query.from);
    if (query.to) builder = builder.lte("created_at", query.to);

    const { data, error, count } = await builder;
    if (error) {
      throw new ApiError(500, "Failed to load admin audit logs", error);
    }

    const rows = (data ?? []) as Array<{
      id: string;
      admin_user_id: string | null;
      action: string;
      target_resource: string;
      target_id: string | null;
      reason: string | null;
      previous_values: unknown;
      new_values: unknown;
      request_id: string | null;
      created_at: string;
    }>;

    const adminIds = Array.from(
      new Set(rows.map((r) => r.admin_user_id).filter((id): id is string => Boolean(id)))
    );
    const adminEmails = new Map<string, string>();
    if (adminIds.length > 0) {
      const { data: profiles } = await supabase.from("profiles").select("id, email").in("id", adminIds);
      for (const p of (profiles ?? []) as Array<{ id: string; email: string }>) {
        adminEmails.set(p.id, p.email);
      }
    }

    return res.json({
      items: rows.map((row) => ({
        id: row.id,
        adminUserId: row.admin_user_id,
        adminEmail: row.admin_user_id ? (adminEmails.get(row.admin_user_id) ?? null) : null,
        action: row.action,
        targetResource: row.target_resource,
        targetId: row.target_id,
        reason: row.reason,
        previousValues: row.previous_values,
        newValues: row.new_values,
        requestId: row.request_id,
        createdAt: row.created_at
      })),
      total: count ?? rows.length,
      limit: query.limit,
      offset: query.offset
    });
  })
);

export default router;

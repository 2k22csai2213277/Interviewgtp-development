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

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  plan: z.enum(["free", "pro", "enterprise"]).optional(),
  pastDue: z.enum(["true", "false"]).optional()
});

const grantPromoSchema = z.object({
  userId: z.string().uuid("Valid user ID required"),
  grantedPlan: z.enum(["pro", "enterprise"]).default("pro"),
  expiresAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const extendPromoSchema = z.object({
  expiresAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const reasonSchema = z.object({
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("subscriptions.read"),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query);
    let builder = supabase
      .from("profiles")
      .select(
        "id, email, full_name, plan, billing_past_due, stripe_customer_id, stripe_subscription_id, razorpay_subscription_id, paid_until, last_payment_ref, last_stripe_event_at, created_at",
        { count: "exact" }
      )
      .order("last_stripe_event_at", { ascending: false, nullsFirst: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.plan) builder = builder.eq("plan", query.plan);
    if (query.pastDue === "true") builder = builder.eq("billing_past_due", true);

    const { data, error, count } = await builder;
    if (error) throw new ApiError(500, "Failed to load subscriptions", error);

    return res.json({
      items: data ?? [],
      total: count ?? 0,
      limit: query.limit,
      offset: query.offset
    });
  })
);

router.get(
  "/promos",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("subscriptions.read"),
  asyncHandler(async (_req, res) => {
    const { data, error } = await supabase
      .from("promotional_access")
      .select("id, user_id, granted_plan, starts_at, expires_at, status, reason, created_at, revoked_at")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingRelationError(error)) {
        return res.json({ items: [], available: false, reason: "migration_021_pending" });
      }
      throw new ApiError(500, "Failed to load promotional access", error);
    }

    return res.json({ items: data ?? [], available: true });
  })
);

router.post(
  "/promos",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("subscriptions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const body = grantPromoSchema.parse(req.body);
    if (Date.parse(body.expiresAt) <= Date.now()) {
      throw new ApiError(400, "Expiry date must be in the future.");
    }

    const { data: user } = await supabase.from("profiles").select("id").eq("id", body.userId).maybeSingle();
    if (!user) throw new ApiError(404, "Target user not found");

    const { data: created, error } = await supabase
      .from("promotional_access")
      .insert({
        user_id: body.userId,
        granted_plan: body.grantedPlan,
        starts_at: new Date().toISOString(),
        expires_at: body.expiresAt,
        status: "active",
        reason: body.reason,
        granted_by: actor.userId
      })
      .select("id, user_id, granted_plan, expires_at, status")
      .single();

    if (error) assertNotMissingSchema(error, "promotional access");

    invalidateAuthCache(undefined, body.userId);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "promo.grant",
      targetResource: "promotional_access",
      targetId: (created as { id?: string } | null)?.id ?? body.userId,
      reason: body.reason,
      previousValues: null,
      newValues: { userId: body.userId, grantedPlan: body.grantedPlan, expiresAt: body.expiresAt },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.status(201).json({ ok: true, promo: created });
  })
);

router.patch(
  "/promos/:id/extend",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("subscriptions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const promoId = z.string().uuid().parse(req.params.id);
    const body = extendPromoSchema.parse(req.body);
    if (Date.parse(body.expiresAt) <= Date.now()) {
      throw new ApiError(400, "New expiry date must be in the future.");
    }

    const { data: prev, error: fetchErr } = await supabase
      .from("promotional_access")
      .select("id, user_id, expires_at, status")
      .eq("id", promoId)
      .maybeSingle();
    if (fetchErr) assertNotMissingSchema(fetchErr, "promotional access");
    if (!prev) throw new ApiError(404, "Promotional access record not found");

    const row = prev as { id: string; user_id: string; expires_at: string; status: string };
    const { error } = await supabase
      .from("promotional_access")
      .update({ expires_at: body.expiresAt, status: "active", updated_at: new Date().toISOString() })
      .eq("id", promoId);
    if (error) throw new ApiError(500, "Failed to extend promotional access", error);

    invalidateAuthCache(undefined, row.user_id);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "promo.extend",
      targetResource: "promotional_access",
      targetId: promoId,
      reason: body.reason,
      previousValues: { expiresAt: row.expires_at, status: row.status },
      newValues: { expiresAt: body.expiresAt, status: "active" },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: promoId, expiresAt: body.expiresAt });
  })
);

router.post(
  "/promos/:id/revoke",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("subscriptions.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const promoId = z.string().uuid().parse(req.params.id);
    const body = reasonSchema.parse(req.body);

    const { data: prev, error: fetchErr } = await supabase
      .from("promotional_access")
      .select("id, user_id, status")
      .eq("id", promoId)
      .maybeSingle();
    if (fetchErr) assertNotMissingSchema(fetchErr, "promotional access");
    if (!prev) throw new ApiError(404, "Promotional access record not found");

    const row = prev as { id: string; user_id: string; status: string };
    const { error } = await supabase
      .from("promotional_access")
      .update({
        status: "revoked",
        revoked_by: actor.userId,
        revoked_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq("id", promoId);
    if (error) throw new ApiError(500, "Failed to revoke promotional access", error);

    invalidateAuthCache(undefined, row.user_id);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "promo.revoke",
      targetResource: "promotional_access",
      targetId: promoId,
      reason: body.reason,
      previousValues: { status: row.status },
      newValues: { status: "revoked" },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({ ok: true, id: promoId, status: "revoked" });
  })
);

export default router;

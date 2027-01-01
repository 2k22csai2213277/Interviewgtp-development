import { config } from "../../config";
import { razorReady } from "../../services/razorpay";
import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireMfaAal2, requirePermission } from "../../middleware/adminAuthMiddleware";
import { authMiddleware } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminReadLimiter } from "../../middleware/rateLimiter";
import { isoDaysAgo, isMissingRelationError, parseRangeDays } from "../../services/admin/adminHelpers";
import { supabase } from "../../services/supabase/client";

const router = Router();

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  status: z.enum(["paid", "failed", "refunded", "partially_refunded", "disputed", "pending"]).optional()
});

// Strictly read-only mirror of verified Stripe webhook events.
router.get(
  "/",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const query = listSchema.parse(req.query);
    let builder = supabase
      .from("stripe_transactions_mirror")
      .select(
        "id, stripe_event_id, stripe_object_id, stripe_customer_id, stripe_subscription_id, user_id, event_type, amount_minor, currency, status, refunded_minor, dispute_status, occurred_at",
        { count: "exact" }
      )
      .order("occurred_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.status) builder = builder.eq("status", query.status);

    const { data, error, count } = await builder;
    if (error) {
      if (isMissingRelationError(error)) {
        return res.json({
          available: false,
          reason: "migration_021_pending",
          items: [],
          total: 0,
          limit: query.limit,
          offset: query.offset
        });
      }
      throw new ApiError(500, "Failed to load payment records", error);
    }

    return res.json({
      available: true,
      items: data ?? [],
      total: count ?? 0,
      limit: query.limit,
      offset: query.offset
    });
  })
);

router.get(
  "/summary",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("payments.read"),
  asyncHandler(async (req, res) => {
    const days = parseRangeDays(req.query.range, 30);
    const sinceIso = isoDaysAgo(days);

    const [txRes, lastWhRes] = await Promise.all([
      supabase
        .from("stripe_transactions_mirror")
        .select("amount_minor, refunded_minor, currency, status, occurred_at")
        .gte("occurred_at", sinceIso)
        .limit(5000),
      supabase
        .from("stripe_events")
        .select("updated_at, status")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ]);

    if (txRes.error && isMissingRelationError(txRes.error)) {
      return res.json({
        available: false,
        reason: "migration_021_pending",
        lastWebhookAt: (lastWhRes.data as { updated_at?: string } | null)?.updated_at ?? null
      });
    }
    if (txRes.error) throw new ApiError(500, "Failed to load payment summary", txRes.error);

    const rows = (txRes.data ?? []) as Array<{
      amount_minor: number;
      refunded_minor: number;
      currency: string;
      status: string;
      occurred_at: string;
    }>;

    const sumBy = (pred: (r: (typeof rows)[number]) => boolean, key: "amount_minor" | "refunded_minor") =>
      rows.filter(pred).reduce((acc, r) => acc + Number(r[key] ?? 0), 0);

    return res.json({
      available: true,
      range: `${days}d`,
      gateways: {
        stripe: Boolean(config.stripeSecretKey && config.stripeWebhookSecret),
        razorpay: razorReady(),
        razorpayRecurring:
          razorReady() && Boolean(process.env.RAZORPAY_MONTHLY_PLAN_ID && process.env.RAZORPAY_ANNUAL_PLAN_ID)
      },
      currency: rows[0]?.currency ?? "inr",
      collectedMinor: sumBy((r) => r.status === "paid", "amount_minor"),
      failedMinor: sumBy((r) => r.status === "failed", "amount_minor"),
      refundedMinor: sumBy(
        (r) => r.status === "refunded" || r.status === "partially_refunded",
        "refunded_minor"
      ),
      disputedCount: rows.filter((r) => r.status === "disputed").length,
      paidCount: rows.filter((r) => r.status === "paid").length,
      failedCount: rows.filter((r) => r.status === "failed").length,
      lastWebhookAt: (lastWhRes.data as { updated_at?: string } | null)?.updated_at ?? null
    });
  })
);

export default router;

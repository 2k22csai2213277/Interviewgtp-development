import express, { Router } from "express";
import { z } from "zod";
import { authMiddleware, requireUser, invalidateAuthCache } from "../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { sessionMutationLimiter } from "../middleware/rateLimiter";
import { config } from "../config";
import { supabase } from "../services/supabase/client";
import { cancelRazor, razorReady, razorRequest, verifySignature } from "../services/razorpay";
import { capture, checkout, priceFor, revokePayment, type Term } from "../services/checkout";

const router = Router();
const plan = (term: Term) =>
  term === "annual" ? process.env.RAZORPAY_ANNUAL_PLAN_ID : process.env.RAZORPAY_MONTHLY_PLAN_ID;
router.get("/options", (_req, res) => {
  const ready = razorReady();
  res.json({
    stripe: Boolean(config.stripeSecretKey && config.stripeWebhookSecret),
    razorpay: {
      once: ready,
      monthly: ready && Boolean(plan("monthly")),
      annual: ready && Boolean(plan("annual"))
    }
  });
});

router.post(
  "/create-checkout",
  authMiddleware,
  sessionMutationLimiter,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const term = z.enum(["monthly", "annual", "once"]).parse(req.body.interval);
    if (!razorReady()) throw new ApiError(503, "Razorpay unavailable");
    const amount = priceFor(term);
    const planId = plan(term);
    if (term !== "once") {
      if (!planId) throw new ApiError(503, "Subscription plan unavailable");
      const details = await razorRequest("plans/" + encodeURIComponent(planId));
      if (
        details.period !== (term === "annual" ? "yearly" : "monthly") ||
        details.interval !== 1 ||
        details.item?.currency !== "INR" ||
        details.item.amount !== amount
      )
        throw new ApiError(503, "Razorpay plan does not match the advertised price");
    }
    const result = await checkout(user.id, "razorpay", term, async (id, expire_by) => {
      const notes = { checkout_id: id };
      const session =
        term === "once"
          ? await razorRequest("payment_links", {
              amount,
              currency: "INR",
              accept_partial: false,
              expire_by,
              reference_id: id,
              notes,
              description: "InterviewGPT Pro - 30 days",
              callback_url: new URL("/settings", config.corsOrigin.split(",")[0]).href,
              callback_method: "get"
            })
          : await razorRequest("subscriptions", {
              plan_id: planId,
              total_count: term === "annual" ? 10 : 120,
              quantity: 1,
              expire_by,
              customer_notify: true,
              notes
            });
      return { id: session.id, url: session.short_url };
    });
    res.json(result);
  })
);

router.post(
  "/cancel",
  authMiddleware,
  sessionMutationLimiter,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { data, error } = await supabase
      .from("profiles")
      .select("razorpay_subscription_id")
      .eq("id", user.id)
      .single();
    if (error || !data?.razorpay_subscription_id) throw new ApiError(409, "No Razorpay subscription found");
    await cancelRazor(data.razorpay_subscription_id);
    res.json({ ok: true });
  })
);

const entity = z.object({ id: z.string().min(1) });
const receipt = entity.extend({
  currency: z.literal("INR"),
  amount: z.number().int().positive(),
  status: z.literal("captured")
});
export const razorWebhook = [
  express.raw({ type: "application/json" }),
  asyncHandler(async (req, res) => {
    if (
      !verifySignature(
        req.body,
        req.get("x-razorpay-signature") ?? "",
        process.env.RAZORPAY_WEBHOOK_SECRET ?? ""
      )
    )
      throw new ApiError(400, "Invalid Razorpay signature");
    const { event, payload, created_at } = JSON.parse(req.body.toString("utf8"));
    const time = z.number().int().positive().parse(created_at);
    if (event === "payment_link.paid" || event === "subscription.charged") {
      const payment = receipt.parse(payload.payment.entity);
      const sub =
        event === "subscription.charged"
          ? entity.extend({ current_end: z.number().int().positive() }).parse(payload.subscription.entity)
          : null;
      const remote =
        sub?.id ?? entity.extend({ status: z.literal("paid") }).parse(payload.payment_link.entity).id;
      await capture("razorpay", remote, payment.id, payment.amount, time, sub?.current_end);
    } else if (["subscription.cancelled", "subscription.completed", "subscription.expired"].includes(event)) {
      const sub = entity.parse(payload.subscription.entity);
      const marked = await supabase
        .from("billing_checkouts")
        .update({ ended: true, checkout_url: null, expires_at: new Date().toISOString() })
        .eq("remote_id", sub.id)
        .eq("gateway", "razorpay");
      if (marked.error) throw new ApiError(500, "Could not close subscription");
      const { data, error } = await supabase
        .from("profiles")
        .update({ razorpay_subscription_id: null })
        .eq("razorpay_subscription_id", sub.id)
        .select("id");
      if (error) throw new ApiError(500, "Could not reconcile subscription");
      for (const row of data ?? []) invalidateAuthCache(undefined, row.id);
    } else if (event === "refund.processed") {
      const refund = entity
        .extend({ payment_id: z.string().min(1), amount: z.number().int().positive() })
        .parse(payload.refund.entity);
      const ref = "razorpay:" + refund.payment_id;
      const tx = await supabase
        .from("stripe_transactions_mirror")
        .select("user_id,amount_minor")
        .eq("stripe_event_id", ref)
        .maybeSingle();
      if (tx.error || !tx.data) throw new ApiError(500, "Missing original receipt");
      const payment = await razorRequest("payments/" + encodeURIComponent(refund.payment_id));
      const full = payment.amount_refunded >= tx.data.amount_minor;
      if (full) await revokePayment(ref);
      const { error } = await supabase.from("stripe_transactions_mirror").upsert(
        {
          stripe_event_id: "razorpay:" + refund.id,
          stripe_object_id: refund.payment_id,
          user_id: tx.data.user_id,
          event_type: "razorpay.refund",
          amount_minor: tx.data.amount_minor,
          refunded_minor: refund.amount,
          status: full ? "refunded" : "partially_refunded",
          occurred_at: new Date(time * 1000).toISOString()
        },
        { onConflict: "stripe_event_id" }
      );
      if (error) throw new ApiError(500, "Could not record refund");
    }
    res.json({ received: true });
  })
];
export default router;

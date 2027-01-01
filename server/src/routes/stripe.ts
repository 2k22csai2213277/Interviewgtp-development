import express, { Router } from "express";
import { checkout, capture, priceFor, revokePayment } from "../services/checkout";
import Stripe from "stripe";
import { z } from "zod";
import { config } from "../config";
import { logger } from "../lib/logger";
import { authMiddleware, invalidateAuthCache, requireUser } from "../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../middleware/errorHandler";
import { supabase } from "../services/supabase/client";

const router = Router();
const inflightCustomerCreation = new Map<string, Promise<string>>();

export const assertStripeBillingConfig = (env: NodeJS.ProcessEnv = process.env) => {
  const nodeEnv = env.NODE_ENV ?? config.nodeEnv;
  const secretKey = env.STRIPE_SECRET_KEY ?? config.stripeSecretKey;
  if (nodeEnv !== "production" || !secretKey) return;

  const missing: string[] = [];
  if (!(env.STRIPE_WEBHOOK_SECRET ?? config.stripeWebhookSecret)) missing.push("STRIPE_WEBHOOK_SECRET");
  if (!(env.STRIPE_PRO_MONTHLY_PRICE_ID ?? config.stripeProMonthlyPriceId)) {
    missing.push("STRIPE_PRO_MONTHLY_PRICE_ID");
  }
  if (!(env.STRIPE_PRO_ANNUAL_PRICE_ID ?? config.stripeProAnnualPriceId)) {
    missing.push("STRIPE_PRO_ANNUAL_PRICE_ID");
  }
  if (missing.length) {
    throw new Error(`Missing required Stripe production env vars: ${missing.join(", ")}`);
  }
};

const getStripe = () => {
  const secret = process.env.STRIPE_SECRET_KEY || config.stripeSecretKey;
  if (!secret) {
    throw new ApiError(500, "Stripe is not configured. Set STRIPE_SECRET_KEY.");
  }
  return new Stripe(secret, { apiVersion: "2025-02-24.acacia" });
};

const parseAllowedOrigins = (): string[] => {
  const raw = config.corsOrigin
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const origins: string[] = [];
  for (const candidate of raw) {
    try {
      origins.push(new URL(candidate).origin);
    } catch {
      // Ignore malformed origin strings.
    }
  }
  return origins.length ? origins : ["http://localhost:5173"];
};

const validateRedirectUrl = (candidate: string | undefined, fallbackPath: string): string => {
  const allowedOrigins = parseAllowedOrigins();
  if (!candidate) {
    return `${allowedOrigins[0]}${fallbackPath}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new ApiError(400, "Invalid redirect URL");
  }
  if (!allowedOrigins.includes(parsed.origin)) {
    throw new ApiError(400, "Redirect URL origin is not allowed");
  }
  return parsed.toString();
};

const checkoutSchema = z.object({
  interval: z.enum(["monthly", "annual", "once"]).default("monthly"),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional()
});

const resolveServerPriceId = (interval: "monthly" | "annual"): string => {
  const priceId =
    interval === "annual"
      ? process.env.STRIPE_PRO_ANNUAL_PRICE_ID || config.stripeProAnnualPriceId
      : process.env.STRIPE_PRO_MONTHLY_PRICE_ID || config.stripeProMonthlyPriceId;
  if (!priceId) {
    throw new ApiError(500, `Stripe price ID for ${interval} billing is not configured`);
  }
  return priceId;
};

const ensureStripeCustomer = async (
  stripe: Stripe,
  user: {
    id: string;
    email: string;
    profile: { full_name?: string | null; stripe_customer_id?: string | null };
  }
): Promise<string> => {
  if (user.profile.stripe_customer_id) {
    return user.profile.stripe_customer_id;
  }

  const pending = inflightCustomerCreation.get(user.id);
  if (pending) return pending;

  const task = (async () => {
    const { data: latestProfile } = await supabase
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", user.id)
      .maybeSingle();

    if (latestProfile?.stripe_customer_id) {
      return String(latestProfile.stripe_customer_id);
    }

    const created = await stripe.customers.create(
      {
        email: user.email,
        name: user.profile.full_name ?? undefined,
        metadata: { userId: user.id }
      },
      { idempotencyKey: `create-customer-${user.id}` }
    );

    const { data: updated } = await supabase
      .from("profiles")
      .update({ stripe_customer_id: created.id })
      .eq("id", user.id)
      .is("stripe_customer_id", null)
      .select("stripe_customer_id")
      .maybeSingle();

    return String(updated?.stripe_customer_id ?? created.id);
  })().finally(() => {
    inflightCustomerCreation.delete(user.id);
  });

  inflightCustomerCreation.set(user.id, task);
  return task;
};

export const mapSubscriptionStatus = (
  status: Stripe.Subscription.Status | string
): { plan: "pro" | "free"; billing_past_due: boolean } | null => {
  if (status === "active" || status === "trialing") {
    return { plan: "pro", billing_past_due: false };
  }
  if (status === "past_due") {
    return { plan: "pro", billing_past_due: true };
  }
  if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
    return { plan: "free", billing_past_due: false };
  }
  return null;
};

router.post(
  "/create-checkout",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = checkoutSchema.parse(req.body);
    const stripe = getStripe();

    const { data: latestProfile } = await supabase
      .from("profiles")
      .select("plan, stripe_customer_id, stripe_subscription_id, billing_past_due")
      .eq("id", user.id)
      .maybeSingle();

    const currentPlan = latestProfile?.plan ?? user.profile.plan;
    const currentSubId = latestProfile?.stripe_subscription_id ?? user.profile.stripe_subscription_id;
    const currentCustomerId = latestProfile?.stripe_customer_id ?? user.profile.stripe_customer_id;

    if (currentPlan === "pro" && currentSubId) {
      let portalUrl: string | undefined;
      if (currentCustomerId) {
        const portal = await stripe.billingPortal.sessions.create({
          customer: String(currentCustomerId),
          return_url: `${parseAllowedOrigins()[0]}/settings`
        });
        portalUrl = portal.url;
      }
      return res.status(409).json({
        error:
          "You already have an active Pro subscription. Manage or change your plan in the billing portal.",
        portalUrl
      });
    }

    const priceId = body.interval === "once" ? null : resolveServerPriceId(body.interval);
    const successUrl = validateRedirectUrl(body.successUrl, "/dashboard?upgraded=true");
    const cancelUrl = validateRedirectUrl(body.cancelUrl, "/pricing");

    const customerId = await ensureStripeCustomer(stripe, user);

    return res.json(
      await checkout(user.id, "stripe", body.interval, (id, expires_at) =>
        stripe.checkout.sessions.create(
          {
            mode: priceId ? "subscription" : "payment",
            expires_at,
            customer: customerId,
            line_items: priceId
              ? [{ price: priceId, quantity: 1 }]
              : [
                  {
                    price_data: {
                      currency: "inr",
                      unit_amount: priceFor("once"),
                      product_data: { name: "InterviewGPT Pro - 30 days" }
                    },
                    quantity: 1
                  }
                ],
            success_url: successUrl,
            cancel_url: cancelUrl,
            metadata: { userId: user.id, checkoutId: id, term: body.interval },
            ...(!priceId ? { payment_intent_data: { metadata: { term: "once" } } } : {})
          },
          { idempotencyKey: id }
        )
      )
    );
  })
);

router.get(
  "/portal",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (!user.profile.stripe_customer_id) throw new ApiError(400, "No Stripe customer found");
    const stripe = getStripe();
    const returnOrigin = parseAllowedOrigins()[0];
    const portal = await stripe.billingPortal.sessions.create({
      customer: user.profile.stripe_customer_id,
      return_url: `${returnOrigin}/settings`
    });
    return res.json({ url: portal.url });
  })
);

const PROCESSING_STALE_MS = 5 * 60_000;

interface StripeTargetProfile {
  paid_until?: string | null;
  razorpay_subscription_id?: string | null;
  id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  last_stripe_event_at: number | null;
}

const isStaleEvent = (
  profile: Pick<StripeTargetProfile, "last_stripe_event_at">,
  eventCreated?: number | null
) =>
  Boolean(
    typeof eventCreated === "number" &&
    eventCreated > 0 &&
    typeof profile.last_stripe_event_at === "number" &&
    eventCreated < profile.last_stripe_event_at
  );

const updateProfileByCustomer = async (
  customerId: string,
  patch: {
    plan?: "pro" | "free";
    billing_past_due?: boolean;
    stripe_subscription_id?: string | null;
    last_stripe_event_at?: number;
  },
  options: { subscriptionId?: string | null; eventCreated?: number | null } = {}
) => {
  const { data: existing, error: fetchError } = await supabase
    .from("profiles")
    .select(
      "id, stripe_customer_id, stripe_subscription_id, last_stripe_event_at, paid_until, razorpay_subscription_id"
    )
    .eq("stripe_customer_id", customerId)
    .maybeSingle();

  if (fetchError) {
    throw new ApiError(500, "Failed to look up Stripe customer profile", fetchError);
  }
  if (!existing) return;

  const profile = existing as StripeTargetProfile;
  if (profile.razorpay_subscription_id || (profile.paid_until && Date.parse(profile.paid_until) > Date.now()))
    return;
  if (
    options.subscriptionId &&
    profile.stripe_subscription_id &&
    profile.stripe_subscription_id !== options.subscriptionId
  ) {
    logger.info(
      {
        customerId,
        subscriptionId: options.subscriptionId,
        activeSubscriptionId: profile.stripe_subscription_id
      },
      "Ignoring Stripe event for non-active subscription"
    );
    return;
  }

  if (isStaleEvent(profile, options.eventCreated)) {
    logger.info(
      { customerId, eventCreated: options.eventCreated, lastEventAt: profile.last_stripe_event_at },
      "Ignoring stale out-of-order Stripe event"
    );
    return;
  }

  const updatePayload = {
    ...patch,
    ...(patch.stripe_subscription_id ? { paid_until: null, last_payment_ref: null } : {}),
    ...(typeof options.eventCreated === "number" && options.eventCreated > 0
      ? { last_stripe_event_at: options.eventCreated }
      : {})
  };

  const { error: updateError } = await supabase.from("profiles").update(updatePayload).eq("id", profile.id);

  if (updateError) {
    throw new ApiError(500, "Failed to update Stripe billing profile", updateError);
  }

  invalidateAuthCache(undefined, String(profile.id));
};

const recordStripeTransactionMirror = async (input: {
  eventId: string;
  objectId: string;
  customerId?: string | null;
  subscriptionId?: string | null;
  userId?: string | null;
  eventType: string;
  amountMinor?: number;
  currency?: string | null;
  status: "paid" | "failed" | "refunded" | "partially_refunded" | "disputed" | "pending";
  refundedMinor?: number;
  disputeStatus?: string | null;
  eventCreated?: number | null;
}) => {
  try {
    let resolvedUserId = input.userId ?? null;
    if (!resolvedUserId && input.customerId) {
      const { data } = await supabase
        .from("profiles")
        .select("id")
        .eq("stripe_customer_id", input.customerId)
        .maybeSingle();
      resolvedUserId = (data as { id?: string } | null)?.id ?? null;
    }

    const occurredAt =
      typeof input.eventCreated === "number" && input.eventCreated > 0
        ? new Date(input.eventCreated * 1000).toISOString()
        : new Date().toISOString();

    const { error } = await supabase.from("stripe_transactions_mirror").upsert(
      {
        stripe_event_id: input.eventId,
        stripe_object_id: input.objectId,
        stripe_customer_id: input.customerId ?? null,
        stripe_subscription_id: input.subscriptionId ?? null,
        user_id: resolvedUserId,
        event_type: input.eventType,
        amount_minor: Math.max(0, Math.floor(input.amountMinor ?? 0)),
        currency: (input.currency ?? "inr").toLowerCase(),
        status: input.status,
        refunded_minor: Math.max(0, Math.floor(input.refundedMinor ?? 0)),
        dispute_status: input.disputeStatus ?? null,
        occurred_at: occurredAt
      },
      { onConflict: "stripe_event_id", ignoreDuplicates: true }
    );
    if (error && !/does not exist|PGRST205/i.test(error.message)) {
      logger.warn({ err: error.message, eventId: input.eventId }, "Failed to mirror Stripe transaction");
    }
  } catch {
    // Mirror ledger is best-effort and must never disrupt verified webhook processing.
  }
};

const claimStripeEvent = async (event: Stripe.Event): Promise<"claimed" | "duplicate"> => {
  const nowIso = new Date().toISOString();
  const { error: insertError } = await supabase
    .from("stripe_events")
    .insert({ id: event.id, event_type: event.type, status: "processing", updated_at: nowIso });

  if (!insertError) return "claimed";

  if ((insertError as { code?: string }).code !== "23505") {
    throw new ApiError(500, "Failed to record Stripe event", insertError);
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("stripe_events")
    .select("status, updated_at")
    .eq("id", event.id)
    .maybeSingle();

  if (fetchErr) {
    throw new ApiError(500, "Failed to check Stripe event state", fetchErr);
  }

  const row = existing as { status?: string; updated_at?: string } | null;
  if (!row || !row.status || row.status === "done") {
    return "duplicate";
  }

  const isStaleProcessing =
    row.status === "processing" &&
    row.updated_at &&
    Date.now() - Date.parse(row.updated_at) >= PROCESSING_STALE_MS;

  if (row.status === "failed" || isStaleProcessing) {
    const { error: reclaimErr } = await supabase
      .from("stripe_events")
      .update({ status: "processing", updated_at: nowIso })
      .eq("id", event.id);
    if (reclaimErr) {
      throw new ApiError(500, "Failed to reclaim Stripe event", reclaimErr);
    }
    return "claimed";
  }

  return "duplicate";
};

export const stripeWebhook = [
  express.raw({ type: "application/json" }),
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    const signature = req.headers["stripe-signature"];
    if (!signature || Array.isArray(signature)) throw new ApiError(400, "Missing Stripe signature");
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || config.stripeWebhookSecret;
    if (!webhookSecret) throw new ApiError(500, "Stripe webhook secret is not configured");

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    } catch {
      throw new ApiError(400, "Invalid Stripe signature");
    }

    const claim = await claimStripeEvent(event);
    if (claim === "duplicate") {
      logger.info({ eventId: event.id, eventType: event.type }, "Skipping duplicate Stripe webhook event");
      return res.json({ received: true, duplicate: true });
    }

    const eventCreated = typeof event.created === "number" ? event.created : null;

    try {
      if (
        event.type === "checkout.session.completed" ||
        event.type === "checkout.session.async_payment_succeeded"
      ) {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;
        const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : (session.subscription?.id ?? null);
        const paymentPaid =
          session.payment_status === "paid" || session.payment_status === "no_payment_required";

        if (!paymentPaid) {
          logger.info(
            { eventId: event.id, userId, paymentStatus: session.payment_status ?? null },
            "Deferring Pro activation until payment completes"
          );
        } else if (session.mode === "payment" || session.metadata?.term === "once") {
          const intent =
            typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
          if (
            !intent ||
            session.currency !== "inr" ||
            session.amount_total !== priceFor("once") ||
            session.payment_status !== "paid"
          )
            throw new ApiError(400, "Unexpected Stripe pass payment");
          await capture("stripe", session.id, intent, session.amount_total, event.created);
        } else if (userId && customerId) {
          const { data: profileData, error: fetchErr } = await supabase
            .from("profiles")
            .select(
              "id, stripe_customer_id, stripe_subscription_id, last_stripe_event_at, paid_until, razorpay_subscription_id"
            )
            .eq("id", userId)
            .maybeSingle();

          if (fetchErr) {
            throw new ApiError(500, "Failed to load profile for Stripe checkout completion", fetchErr);
          }

          const profile = profileData as StripeTargetProfile | null;
          if (
            profile &&
            !profile.razorpay_subscription_id &&
            (!profile.paid_until || Date.parse(profile.paid_until) <= Date.now()) &&
            (!profile.stripe_customer_id || profile.stripe_customer_id === customerId) &&
            !isStaleEvent(profile, eventCreated)
          ) {
            const { error: updateErr } = await supabase
              .from("profiles")
              .update({
                plan: "pro",
                paid_until: null,
                last_payment_ref: null,
                billing_past_due: false,
                stripe_customer_id: customerId,
                stripe_subscription_id: subscriptionId,
                ...(eventCreated ? { last_stripe_event_at: eventCreated } : {})
              })
              .eq("id", userId);

            if (updateErr) {
              throw new ApiError(500, "Failed to activate Pro plan on checkout completion", updateErr);
            }
            invalidateAuthCache(undefined, userId);
          }
        }
      }

      if (
        event.type === "customer.subscription.created" ||
        event.type === "customer.subscription.updated" ||
        event.type === "customer.subscription.deleted"
      ) {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId =
          typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
        const mapped = mapSubscriptionStatus(subscription.status);
        if (customerId && mapped) {
          await updateProfileByCustomer(
            customerId,
            {
              ...mapped,
              stripe_subscription_id: mapped.plan === "free" ? null : subscription.id
            },
            { subscriptionId: subscription.id, eventCreated }
          );
        }
      }

      if (event.type === "invoice.payment_failed") {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        const subscriptionId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : (invoice.subscription?.id ?? null);
        if (customerId) {
          await updateProfileByCustomer(
            customerId,
            { plan: "pro", billing_past_due: true },
            { subscriptionId, eventCreated }
          );
          await recordStripeTransactionMirror({
            eventId: event.id,
            objectId: invoice.id ?? event.id,
            customerId,
            subscriptionId,
            eventType: event.type,
            amountMinor: invoice.amount_due ?? 0,
            currency: invoice.currency,
            status: "failed",
            eventCreated
          });
        }
      }

      if (event.type === "invoice.paid") {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        const subscriptionId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : (invoice.subscription?.id ?? null);
        if (customerId && subscriptionId) {
          await updateProfileByCustomer(
            customerId,
            { plan: "pro", billing_past_due: false },
            { subscriptionId, eventCreated }
          );
          await recordStripeTransactionMirror({
            eventId: event.id,
            objectId: invoice.id ?? event.id,
            customerId,
            subscriptionId,
            eventType: event.type,
            amountMinor: invoice.amount_paid ?? 0,
            currency: invoice.currency,
            status: "paid",
            eventCreated
          });
        }
      }

      if (event.type === "charge.refunded") {
        const charge = event.data.object as Stripe.Charge;
        const customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
        const isFullRefund =
          typeof charge.amount === "number" &&
          charge.amount > 0 &&
          typeof charge.amount_refunded === "number" &&
          charge.amount_refunded >= charge.amount;
        const intent =
          typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
        if (isFullRefund && intent && charge.metadata?.term === "once") {
          await revokePayment("stripe:" + intent);
        } else if (customerId && isFullRefund) {
          logger.warn(
            { eventId: event.id, customerId, amount: charge.amount, amountRefunded: charge.amount_refunded },
            "Full Stripe refund processed; downgrading customer to free plan"
          );
          await updateProfileByCustomer(
            customerId,
            { plan: "free", billing_past_due: false, stripe_subscription_id: null },
            { eventCreated }
          );
        } else if (customerId) {
          logger.info(
            { eventId: event.id, customerId, amount: charge.amount, amountRefunded: charge.amount_refunded },
            "Partial Stripe refund received; keeping current subscription status"
          );
        }
        await recordStripeTransactionMirror({
          eventId: event.id,
          objectId: charge.id ?? event.id,
          customerId,
          eventType: event.type,
          amountMinor: charge.amount ?? 0,
          refundedMinor: charge.amount_refunded ?? 0,
          currency: charge.currency,
          status: isFullRefund ? "refunded" : "partially_refunded",
          eventCreated
        });
      }

      if (event.type === "charge.dispute.created") {
        const dispute = event.data.object as Stripe.Dispute;
        const charge = typeof dispute.charge === "object" && dispute.charge ? dispute.charge : null;
        const customerId =
          charge && typeof charge.customer === "string"
            ? charge.customer
            : charge?.customer && typeof charge.customer === "object"
              ? charge.customer.id
              : null;
        logger.error(
          { eventId: event.id, disputeId: dispute.id, customerId, reason: dispute.reason },
          "Stripe payment dispute created; review required"
        );
        if (customerId) {
          await updateProfileByCustomer(
            customerId,
            { plan: "free", billing_past_due: true },
            { eventCreated }
          );
        }
        await recordStripeTransactionMirror({
          eventId: event.id,
          objectId: dispute.id ?? event.id,
          customerId,
          eventType: event.type,
          amountMinor: dispute.amount ?? 0,
          currency: dispute.currency,
          status: "disputed",
          disputeStatus: dispute.status ?? "needs_response",
          eventCreated
        });
      }

      const { error: doneErr } = await supabase
        .from("stripe_events")
        .update({ status: "done", updated_at: new Date().toISOString() })
        .eq("id", event.id);

      if (doneErr) {
        throw new ApiError(500, "Failed to finalize Stripe event status", doneErr);
      }

      logger.info({ eventId: event.id, eventType: event.type }, "Processed Stripe webhook event");
      return res.json({ received: true });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      logger.error({ eventId: event.id, eventType: event.type, reason }, "Stripe webhook processing failed");

      const { error: failMarkErr } = await supabase
        .from("stripe_events")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", event.id);

      if (failMarkErr) {
        await supabase.from("stripe_events").delete().eq("id", event.id);
      }

      throw error instanceof ApiError ? error : new ApiError(500, "Failed to process Stripe webhook", error);
    }
  })
];

export default router;

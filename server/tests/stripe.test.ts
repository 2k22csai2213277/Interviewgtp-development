import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

// Mock Stripe & Supabase state
const mockState = vi.hoisted(() => ({
  profile: {
    id: "user-123",
    email: "cand@example.com",
    full_name: "Candidate",
    plan: "free",
    stripe_customer_id: null as string | null,
    stripe_subscription_id: null as string | null,
    billing_past_due: false,
    last_stripe_event_at: null as number | null
  },
  seenEvents: new Map<string, { id: string; event_type?: string; status?: string; updated_at?: string }>(),
  failNextProfileUpdate: false,
  profileUpdates: [] as Array<Record<string, unknown>>,
  customersCreated: 0,
  checkoutParams: null as Record<string, unknown> | null,
  webhookEvent: null as Record<string, unknown> | null,
  throwSignatureError: false
}));

vi.mock("stripe", () => {
  class MockStripe {
    customers = {
      create: vi.fn(async () => {
        mockState.customersCreated += 1;
        await new Promise((r) => setTimeout(r, 20));
        return { id: `cus_created_${mockState.customersCreated}` };
      })
    };
    checkout = {
      sessions: {
        create: vi.fn(async (params: Record<string, unknown>) => {
          mockState.checkoutParams = params;
          return { id: "cs_test", url: "https://checkout.stripe.test/session" };
        })
      }
    };
    billingPortal = {
      sessions: {
        create: vi.fn(async () => ({ url: "https://billing.stripe.test/portal" }))
      }
    };
    webhooks = {
      constructEvent: vi.fn(() => {
        if (mockState.throwSignatureError) {
          throw new Error("Invalid signature");
        }
        return mockState.webhookEvent;
      })
    };
  }
  return { default: MockStripe };
});

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: mockState.profile.id,
      email: mockState.profile.email,
      accessToken: "tok",
      authMetadata: {},
      profile: { ...mockState.profile } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!,
  invalidateAuthCache: vi.fn()
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: { id: "reserved" } })),
    from: (table: string) => {
      if (table === "billing_checkouts")
        return {
          update: () => ({
            eq: () => ({ select: () => ({ single: async () => ({ data: { id: "reserved" } }) }) })
          })
        };
      if (table === "stripe_events") {
        return {
          insert: async (row: { id: string; event_type?: string; status?: string; updated_at?: string }) => {
            if (mockState.seenEvents.has(row.id)) {
              return { error: { code: "23505", message: "duplicate key" } };
            }
            mockState.seenEvents.set(row.id, { status: "processing", ...row });
            return { error: null };
          },
          select: () => ({
            eq: (_col: string, id: string) => ({
              maybeSingle: async () => ({ data: mockState.seenEvents.get(id) ?? null, error: null })
            })
          }),
          update: (patch: { status?: string; updated_at?: string }) => {
            const chain = {
              eq: (_col: string, id: string) => {
                const existing = mockState.seenEvents.get(id);
                if (existing) {
                  mockState.seenEvents.set(id, { ...existing, ...patch });
                }
                return chain;
              },
              then: (resolve: (val: { error: null }) => void) =>
                Promise.resolve({ error: null }).then(resolve)
            };
            return chain;
          },
          delete: () => ({
            eq: async (_col: string, id: string) => {
              mockState.seenEvents.delete(id);
              return { error: null };
            }
          })
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { ...mockState.profile }, error: null }),
              single: async () => ({ data: { ...mockState.profile }, error: null })
            })
          }),
          update: (payload: Record<string, unknown>) => {
            if (mockState.failNextProfileUpdate) {
              mockState.failNextProfileUpdate = false;
              const failErr = { message: "transient db write error" };
              const failChain = {
                eq: () => failChain,
                is: () => failChain,
                select: () => ({
                  maybeSingle: async () => ({ data: null, error: failErr }),
                  single: async () => ({ data: null, error: failErr })
                }),
                then: (resolve: (val: { error: typeof failErr }) => void) =>
                  Promise.resolve({ error: failErr }).then(resolve)
              };
              return failChain;
            }
            mockState.profileUpdates.push(payload);
            Object.assign(mockState.profile, payload);
            const chain = {
              eq: () => chain,
              is: () => chain,
              select: () => ({
                maybeSingle: async () => ({ data: { ...mockState.profile }, error: null }),
                single: async () => ({ data: { ...mockState.profile }, error: null })
              }),
              then: (resolve: (val: { error: null }) => void) =>
                Promise.resolve({ error: null }).then(resolve)
            };
            return chain;
          }
        };
      }
      return {};
    }
  }
}));

import stripeRoutes, { assertStripeBillingConfig, stripeWebhook } from "../src/routes/stripe";
import { config } from "../src/config";

const startStripeTestServer = () => {
  const app = express();
  app.post("/api/stripe/webhook", ...stripeWebhook);
  app.use(express.json());
  app.use("/api/stripe", stripeRoutes);
  app.use(errorHandler);
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe("Stripe billing security hardening", () => {
  beforeEach(() => {
    config.stripeSecretKey = "sk_test_mock";
    config.stripeWebhookSecret = "whsec_mock";
    config.corsOrigin = "http://localhost:5173";
    process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_official_monthly";
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID = "price_official_annual";
    mockState.profile = {
      id: "user-123",
      email: "cand@example.com",
      full_name: "Candidate",
      plan: "free",
      stripe_customer_id: null,
      stripe_subscription_id: null,
      billing_past_due: false,
      last_stripe_event_at: null
    };
    mockState.failNextProfileUpdate = false;
    mockState.seenEvents.clear();
    mockState.profileUpdates = [];
    mockState.customersCreated = 0;
    mockState.checkoutParams = null;
    mockState.webhookEvent = null;
    mockState.throwSignatureError = false;
  });

  it("ignores client-supplied malicious priceId and rejects foreign redirect URLs", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      const evilRedirectRes = await fetch(`${baseUrl}/api/stripe/create-checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interval: "monthly",
          priceId: "price_attacker_1cent",
          successUrl: "https://evil.phishing.test/steal",
          cancelUrl: "http://localhost:5173/pricing"
        })
      });
      expect(evilRedirectRes.status).toBe(400);

      const validRes = await fetch(`${baseUrl}/api/stripe/create-checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interval: "monthly",
          priceId: "price_attacker_1cent",
          successUrl: "http://localhost:5173/dashboard?upgraded=true",
          cancelUrl: "http://localhost:5173/pricing"
        })
      });
      expect(validRes.status).toBe(200);
      expect(mockState.checkoutParams?.line_items).toEqual([
        { price: "price_official_monthly", quantity: 1 }
      ]);
    } finally {
      server.close();
    }
  });

  it("creates Stripe customer at most once across concurrent checkout requests", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      const makeReq = () =>
        fetch(`${baseUrl}/api/stripe/create-checkout`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            interval: "annual",
            successUrl: "http://localhost:5173/dashboard?upgraded=true",
            cancelUrl: "http://localhost:5173/pricing"
          })
        });

      const [r1, r2] = await Promise.all([makeReq(), makeReq()]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(mockState.customersCreated).toBe(1);
    } finally {
      server.close();
    }
  });

  it("rejects bad webhook signatures cleanly and deduplicates replayed events via stripe_events", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.throwSignatureError = true;
      const badSigRes = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "bad" },
        body: JSON.stringify({})
      });
      expect(badSigRes.status).toBe(400);

      mockState.throwSignatureError = false;
      mockState.webhookEvent = {
        id: "evt_replay_1",
        type: "checkout.session.completed",
        data: {
          object: {
            customer: "cus_1",
            subscription: "sub_1",
            payment_status: "paid",
            metadata: { userId: "user-123" }
          }
        }
      };

      const first = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=sig" },
        body: JSON.stringify({ ok: true })
      });
      expect(first.status).toBe(200);
      expect(mockState.profileUpdates).toHaveLength(1);

      // Replay exact same event id -> must NOT update profile again
      const replay = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=sig" },
        body: JSON.stringify({ ok: true })
      });
      expect(replay.status).toBe(200);
      expect(mockState.profileUpdates).toHaveLength(1);
    } finally {
      server.close();
    }
  });

  it("keeps pro with billing_past_due=true on past_due / invoice.payment_failed and downgrades on canceled", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.profile.stripe_customer_id = "cus_999";
      mockState.webhookEvent = {
        id: "evt_past_due",
        type: "customer.subscription.updated",
        data: { object: { id: "sub_9", customer: "cus_999", status: "past_due" } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("pro");
      expect(mockState.profile.billing_past_due).toBe(true);

      mockState.webhookEvent = {
        id: "evt_canceled",
        type: "customer.subscription.deleted",
        data: { object: { id: "sub_9", customer: "cus_999", status: "canceled" } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("free");
      expect(mockState.profile.billing_past_due).toBe(false);
    } finally {
      server.close();
    }
  });

  it("ignores checkout.session.completed with mismatched customer ID and fails fast in prod if price IDs missing", async () => {
    expect(() =>
      assertStripeBillingConfig({
        NODE_ENV: "production",
        STRIPE_SECRET_KEY: "sk_live_x"
      } as NodeJS.ProcessEnv)
    ).toThrow(/STRIPE_PRO_MONTHLY_PRICE_ID/);

    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.profile.stripe_customer_id = "cus_legit";
      mockState.webhookEvent = {
        id: "evt_mismatch",
        type: "checkout.session.completed",
        data: {
          object: {
            customer: "cus_attacker",
            subscription: "sub_bad",
            payment_status: "paid",
            metadata: { userId: "user-123" }
          }
        }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("free");
      expect(mockState.profile.stripe_customer_id).toBe("cus_legit");
    } finally {
      server.close();
    }
  });

  it("A3: retries webhook after DB failure (500, not marked done) and upgrades user on redelivery", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.failNextProfileUpdate = true;
      mockState.webhookEvent = {
        id: "evt_retry_db_1",
        created: 1700000100,
        type: "checkout.session.completed",
        data: {
          object: {
            customer: "cus_new",
            subscription: "sub_new",
            payment_status: "paid",
            metadata: { userId: "user-123" }
          }
        }
      };

      const first = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(first.status).toBe(500);
      expect(mockState.profile.plan).toBe("free");
      expect(mockState.seenEvents.get("evt_retry_db_1")?.status).not.toBe("done");

      // Redelivery succeeds cleanly and marks event done
      const second = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(second.status).toBe(200);
      expect(mockState.profile.plan).toBe("pro");
      expect(mockState.profile.stripe_subscription_id).toBe("sub_new");

      // Third delivery after success is deduped cleanly
      const third = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(third.status).toBe(200);
      expect(mockState.profileUpdates).toHaveLength(1);
    } finally {
      server.close();
    }
  });

  it("A3: ignores deleted events for an old subscription and preserves correct plan under out-of-order events", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.profile.plan = "pro";
      mockState.profile.stripe_customer_id = "cus_1";
      mockState.profile.stripe_subscription_id = "sub_current";
      mockState.profile.last_stripe_event_at = 1700000500;

      // Deleted event for old subscription must NOT downgrade user
      mockState.webhookEvent = {
        id: "evt_old_sub_deleted",
        created: 1700000600,
        type: "customer.subscription.deleted",
        data: { object: { id: "sub_old", customer: "cus_1", status: "canceled" } }
      };
      const oldRes = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(oldRes.status).toBe(200);
      expect(mockState.profile.plan).toBe("pro");
      expect(mockState.profile.stripe_subscription_id).toBe("sub_current");

      // Out-of-order: newer deleted (t=800) arrives before older updated (t=700) -> final plan must stay free
      mockState.webhookEvent = {
        id: "evt_newer_deleted",
        created: 1700000800,
        type: "customer.subscription.deleted",
        data: { object: { id: "sub_current", customer: "cus_1", status: "canceled" } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("free");

      mockState.webhookEvent = {
        id: "evt_stale_updated",
        created: 1700000700,
        type: "customer.subscription.updated",
        data: { object: { id: "sub_current", customer: "cus_1", status: "active" } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("free");
    } finally {
      server.close();
    }
  });

  it("A3: returns 409 on /create-checkout when user already has an active or past_due pro subscription", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.profile.plan = "pro";
      mockState.profile.stripe_customer_id = "cus_existing";
      mockState.profile.stripe_subscription_id = "sub_existing";

      const res = await fetch(`${baseUrl}/api/stripe/create-checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interval: "monthly",
          successUrl: "http://localhost:5173/dashboard?upgraded=true",
          cancelUrl: "http://localhost:5173/pricing"
        })
      });
      expect(res.status).toBe(409);
      const body = (await res.json()) as { error?: string; portalUrl?: string };
      expect(body.error).toMatch(/already/i);
      expect(body.portalUrl).toContain("billing.stripe.test");
    } finally {
      server.close();
    }
  });

  it("defers Pro activation on unpaid checkout and downgrades on full refund", async () => {
    const { server, baseUrl } = startStripeTestServer();
    try {
      mockState.webhookEvent = {
        id: "evt_unpaid_checkout",
        type: "checkout.session.completed",
        data: {
          object: {
            customer: "cus_unpaid",
            subscription: "sub_unpaid",
            payment_status: "unpaid",
            metadata: { userId: "user-123" }
          }
        }
      };
      const unpaidRes = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(unpaidRes.status).toBe(200);
      expect(mockState.profile.plan).toBe("free");

      // Partial refund must NOT downgrade Pro
      mockState.profile.plan = "pro";
      mockState.profile.stripe_customer_id = "cus_refund";
      mockState.profile.stripe_subscription_id = "sub_refund";
      mockState.webhookEvent = {
        id: "evt_partial_refund",
        type: "charge.refunded",
        data: { object: { customer: "cus_refund", amount: 49900, amount_refunded: 10000 } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("pro");

      // Full refund downgrades to free and clears subscription id
      mockState.webhookEvent = {
        id: "evt_full_refund",
        type: "charge.refunded",
        data: { object: { customer: "cus_refund", amount: 49900, amount_refunded: 49900 } }
      };
      await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "sig" },
        body: "{}"
      });
      expect(mockState.profile.plan).toBe("free");
      expect(mockState.profile.stripe_subscription_id).toBeNull();
    } finally {
      server.close();
    }
  });
});

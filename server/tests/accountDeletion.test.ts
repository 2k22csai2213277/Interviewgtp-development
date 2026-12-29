import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  profile: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "delete-test@example.com",
    plan: "pro",
    stripe_customer_id: "cus_del_1",
    stripe_subscription_id: "sub_del_1",
    deletion_requested_at: null as string | null
  },
  failStripeCancel: false,
  stripeCancelCalls: 0,
  stripeDelCalls: 0,
  storageRemoveError: null as { message: string } | null,
  storageFilesAfterRemove: [] as Array<{ name: string }>,
  removedPaths: [] as string[],
  deletedTables: [] as string[],
  deletedAuthUsers: [] as string[],
  enqueuedJobs: [] as Array<Record<string, unknown>>,
  claimedJob: null as Record<string, unknown> | null,
  jobUpdates: [] as Array<Record<string, unknown>>,
  signInUserId: "11111111-1111-4111-8111-111111111111"
}));

vi.mock("stripe", () => ({
  default: class {
    subscriptions = {
      cancel: vi.fn(async () => {
        state.stripeCancelCalls += 1;
        if (state.failStripeCancel) {
          throw new Error("Stripe API outage 503");
        }
        return {};
      })
    };
    customers = {
      del: vi.fn(async () => {
        state.stripeDelCalls += 1;
        return {};
      })
    };
  }
}));

vi.mock("../src/middleware/rateLimiter", () => ({
  signupLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  loginLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  refreshLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  passwordResetLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  globalApiLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  sessionMutationLimiter: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
}));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (state.profile.deletion_requested_at) {
      res.status(403).json({ error: "Account deletion is in progress" });
      return;
    }
    req.user = {
      id: USER_ID,
      email: state.profile.email,
      accessToken: "tok-a5",
      authMetadata: {},
      profile: { ...state.profile } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!,
  invalidateAuthCache: vi.fn(),
  revokeAuthToken: vi.fn()
}));

vi.mock("../src/services/supabase/client", () => {
  const makeBuilder = (table: string) => {
    let isDelete = false;
    let pendingUpdate: Record<string, unknown> | null = null;
    const filters: Array<[string, unknown]> = [];

    const exec = async () => {
      if (table === "profiles") {
        if (pendingUpdate) {
          Object.assign(state.profile, pendingUpdate);
          return { data: [{ ...state.profile }], error: null };
        }
        if (isDelete) {
          state.deletedTables.push("profiles");
          return { data: [], error: null };
        }
        return { data: { ...state.profile }, error: null };
      }
      if (table === "resumes" && !isDelete) {
        return {
          data: [{ id: "res-1", user_id: USER_ID, file_url: `${USER_ID}/resume.pdf` }],
          error: null
        };
      }
      if (isDelete) {
        state.deletedTables.push(table);
        return { data: [], error: null };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, unknown> = {
      select: () => chain,
      update: (payload: Record<string, unknown>) => {
        pendingUpdate = payload;
        return chain;
      },
      upsert: (payload: Record<string, unknown>) => {
        if (table === "jobs") state.enqueuedJobs.push(payload);
        return {
          select: async () => ({ data: [{ id: "job-del-1" }], error: null })
        };
      },
      delete: () => {
        isDelete = true;
        return chain;
      },
      eq: (c: string, v: unknown) => {
        filters.push([c, v]);
        if (table === "jobs" && pendingUpdate) {
          state.jobUpdates.push(pendingUpdate);
          return Promise.resolve({ error: null });
        }
        return chain;
      },
      neq: () => chain,
      or: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => exec(),
      single: async () => exec(),
      then: (resolve: (v: unknown) => void) => exec().then(resolve)
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => makeBuilder(table),
      rpc: vi.fn(async (fn: string) => {
        if (fn === "claim_next_job") {
          const j = state.claimedJob;
          state.claimedJob = null;
          return { data: j ? [j] : [], error: null };
        }
        return { data: null, error: null };
      }),
      storage: {
        from: () => ({
          list: async () => ({ data: state.storageFilesAfterRemove, error: null }),
          remove: async (paths: string[]) => {
            state.removedPaths.push(...paths);
            return { data: [], error: state.storageRemoveError };
          }
        })
      }
    },
    createSupabaseAuthClient: () => ({
      auth: {
        signInWithPassword: vi.fn(async () => ({
          data: {
            user: { id: state.signInUserId, email: state.profile.email },
            session: { access_token: "new-tok", user: { id: state.signInUserId } }
          },
          error: null
        })),
        admin: {
          signOut: vi.fn(async () => ({ error: null })),
          deleteUser: vi.fn(async (id: string) => {
            state.deletedAuthUsers.push(id);
            return { data: {}, error: null };
          })
        }
      }
    })
  };
});

describe("A5: Safe ordered account deletion job & login blocking", () => {
  beforeEach(() => {
    state.profile = {
      id: USER_ID,
      email: "delete-test@example.com",
      plan: "pro",
      stripe_customer_id: "cus_del_1",
      stripe_subscription_id: "sub_del_1",
      deletion_requested_at: null
    };
    state.failStripeCancel = false;
    state.stripeCancelCalls = 0;
    state.stripeDelCalls = 0;
    state.storageRemoveError = null;
    state.storageFilesAfterRemove = [];
    state.removedPaths = [];
    state.deletedTables = [];
    state.deletedAuthUsers = [];
    state.enqueuedJobs = [];
    state.claimedJob = null;
    state.jobUpdates = [];
  });

  it("DELETE /me returns 202 scheduled, marks deletion_requested_at, and blocks subsequent logins", async () => {
    const authRoutes = (await import("../src/routes/auth")).default;
    const app = express();
    app.use(express.json());
    app.use("/api/v1/auth", authRoutes);
    app.use(errorHandler);

    const server = app.listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const res = await fetch(`${baseUrl}/api/v1/auth/me`, { method: "DELETE" });
      expect(res.status).toBe(202);
      const body = (await res.json()) as { status?: string };
      expect(body.status).toBe("scheduled");
      expect(state.profile.deletion_requested_at).toBeTruthy();
      expect(state.enqueuedJobs.some((j) => j.job_type === "account_deletion")).toBe(true);
      // Auth user and child data must NOT have been half-deleted synchronously before billing/storage steps run
      expect(state.deletedAuthUsers).toHaveLength(0);

      // Login must be blocked once deletion_requested_at is set
      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: state.profile.email, password: "Password123!" })
      });
      expect(loginRes.status).toBe(403);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("aborts account_deletion before deleting data when Stripe fails, surfaces storage {error}, and completes on retry", async () => {
    const { config } = await import("../src/config");
    config.stripeSecretKey = "sk_test_a5";
    const { processPendingSessionJobs } = await import("../src/jobs/queue");

    const buildJob = (attempts: number) => ({
      id: "job-del-1",
      queue: "sessions",
      job_type: "account_deletion",
      idempotency_key: `account-deletion:${USER_ID}`,
      payload: {
        userId: USER_ID,
        email: state.profile.email,
        stripeCustomerId: "cus_del_1",
        stripeSubscriptionId: "sub_del_1"
      },
      attempts,
      max_attempts: 5
    });

    // Attempt 1: Stripe fails -> NO storage/data/auth deleted; job stays pending for retry
    state.failStripeCancel = true;
    state.claimedJob = buildJob(1);
    await processPendingSessionJobs(1);
    expect(state.stripeCancelCalls).toBe(1);
    expect(state.removedPaths).toHaveLength(0);
    expect(state.deletedTables).toHaveLength(0);
    expect(state.deletedAuthUsers).toHaveLength(0);
    expect(state.jobUpdates.some((u) => u.status === "pending")).toBe(true);

    // Attempt 2: Stripe succeeds, storage.remove resolves with { error } -> surfaced, child data & auth NOT deleted
    state.failStripeCancel = false;
    state.storageRemoveError = { message: "Storage permission denied" };
    state.claimedJob = buildJob(2);
    await processPendingSessionJobs(1);
    expect(state.stripeDelCalls).toBe(1);
    expect(state.deletedTables).toHaveLength(0);
    expect(state.deletedAuthUsers).toHaveLength(0);
    expect(state.jobUpdates.some((u) => String(u.last_error ?? "").includes("Storage"))).toBe(true);

    // Attempt 3: Storage succeeds -> child data deleted, auth user deleted LAST, job completed with scrubbed payload
    state.storageRemoveError = null;
    state.claimedJob = buildJob(3);
    await processPendingSessionJobs(1);
    expect(state.deletedTables).toContain("sessions");
    expect(state.deletedTables).toContain("profiles");
    expect(state.deletedAuthUsers).toEqual([USER_ID]);
    expect(state.jobUpdates.some((u) => u.status === "completed")).toBe(true);
  });
});

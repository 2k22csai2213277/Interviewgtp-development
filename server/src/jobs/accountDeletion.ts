import { cancelRazor } from "../services/razorpay";
import Stripe from "stripe";
import { config } from "../config";
import { logger } from "../lib/logger";
import { invalidateAuthCache } from "../middleware/authMiddleware";
import { listOwnedResumes } from "../repositories/resumeRepository";
import { createSupabaseAuthClient, supabase } from "../services/supabase/client";

export interface AccountDeletionJobPayload {
  userId: string;
  email: string;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}

const isStripeMissingError = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as { statusCode?: number; code?: string; message?: string };
  return (
    e.statusCode === 404 ||
    e.code === "resource_missing" ||
    /no such (subscription|customer)/i.test(e.message ?? "")
  );
};

const isAuthUserMissingError = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; message?: string };
  return e.status === 404 || /user not found/i.test(e.message ?? "");
};

const USER_OWNED_CHILD_TABLES = [
  "ai_evaluation_logs",
  "evaluations",
  "user_skills",
  "leaderboard_weekly",
  "mock_messages",
  "notifications",
  "usage_counters",
  "resumes",
  "sessions"
] as const;

export const runAccountDeletionJob = async (
  payload: AccountDeletionJobPayload,
  currentJobId?: string
): Promise<{ deleted: true; userId: string }> => {
  const { userId, email } = payload;

  // Step 1: Ensure deletion_requested_at is set and invalidate auth cache
  const nowIso = new Date().toISOString();
  const { data: profileRow, error: profileReadErr } = await supabase
    .from("profiles")
    .select("id, stripe_customer_id, stripe_subscription_id, deletion_requested_at, razorpay_subscription_id")
    .eq("id", userId)
    .maybeSingle();

  if (profileReadErr) {
    throw new Error(`Account deletion step 1 failed reading profile: ${profileReadErr.message}`);
  }

  if (profileRow && !(profileRow as { deletion_requested_at?: string | null }).deletion_requested_at) {
    const { error: markErr } = await supabase
      .from("profiles")
      .update({ deletion_requested_at: nowIso })
      .eq("id", userId);
    if (markErr) {
      throw new Error(`Account deletion step 1 failed marking deletion_requested_at: ${markErr.message}`);
    }
  }
  invalidateAuthCache(undefined, userId);

  if (profileRow?.razorpay_subscription_id) await cancelRazor(profileRow.razorpay_subscription_id, true);
  // Step 2: Cancel active Stripe subscription & delete Stripe customer FIRST (abort if non-404 fails)
  const stripeSubId =
    (profileRow as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id ??
    payload.stripeSubscriptionId ??
    null;
  const stripeCustId =
    (profileRow as { stripe_customer_id?: string | null } | null)?.stripe_customer_id ??
    payload.stripeCustomerId ??
    null;

  if (stripeSubId || stripeCustId) {
    if (!config.stripeSecretKey) {
      throw new Error(
        "Account deletion aborted before data removal: STRIPE_SECRET_KEY is not configured on worker to cancel billing"
      );
    }
    const stripe = new Stripe(config.stripeSecretKey);
    if (stripeSubId) {
      try {
        await stripe.subscriptions.cancel(stripeSubId);
      } catch (err) {
        if (!isStripeMissingError(err)) {
          throw new Error(
            `Account deletion aborted before data removal: Stripe subscription cancel failed: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }
    }
    if (stripeCustId) {
      try {
        await stripe.customers.del(stripeCustId);
      } catch (err) {
        if (!isStripeMissingError(err)) {
          throw new Error(
            `Account deletion aborted before data removal: Stripe customer delete failed: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }
    }
  }

  // Step 3: Remove storage objects (inspect { error } and verify bucket folder empty)
  const { data: resumes, error: resumeListErr } = await listOwnedResumes(userId);
  if (resumeListErr) {
    throw new Error(`Account deletion failed listing resumes: ${resumeListErr.message}`);
  }
  const { data: bucketFiles, error: storageListErr } = await supabase.storage.from("resumes").list(userId);
  if (storageListErr) {
    throw new Error(`Account deletion failed listing storage folder: ${storageListErr.message}`);
  }

  const allPaths = Array.from(
    new Set(
      [
        ...(resumes ?? []).map((r) => String((r as { file_url?: unknown }).file_url ?? "").trim()),
        ...(bucketFiles ?? []).map((item) => (item.name ? `${userId}/${item.name}` : ""))
      ].filter(Boolean)
    )
  );

  if (allPaths.length > 0) {
    const { error: removeErr } = await supabase.storage.from("resumes").remove(allPaths);
    if (removeErr) {
      throw new Error(`Account deletion Storage removal failed: ${removeErr.message}`);
    }
    const { data: remaining, error: verifyErr } = await supabase.storage.from("resumes").list(userId);
    if (verifyErr) {
      throw new Error(`Account deletion Storage verification failed: ${verifyErr.message}`);
    }
    if ((remaining ?? []).length > 0) {
      throw new Error("Account deletion Storage cleanup incomplete: objects still remain");
    }
  }

  // Step 4: Delete child rows + user-referencing jobs + profile
  for (const table of USER_OWNED_CHILD_TABLES) {
    const { error: delErr } = await supabase.from(table).delete().eq("user_id", userId);
    if (delErr) {
      throw new Error(`Account deletion failed cleaning ${table}: ${delErr.message}`);
    }
  }

  // Remove/anonymize queued jobs whose payload references this userId or email (excluding active deletion job)
  // Run parameterized equality filters separately to avoid PostgREST .or() string-interpolation injection.
  const cleanupByField = async (field: "userId" | "email", value: string) => {
    let q = supabase.from("jobs").delete().eq(`payload->>${field}`, value);
    if (currentJobId) {
      q = q.neq("id", currentJobId);
    }
    const { error: err } = await q;
    if (err) {
      logger.warn({ userId, field, reason: err.message }, "Non-fatal warning cleaning user job payloads");
    }
  };
  await cleanupByField("userId", userId);
  if (email) {
    await cleanupByField("email", email);
  }

  const { error: profileDelErr } = await supabase.from("profiles").delete().eq("id", userId);
  if (profileDelErr) {
    throw new Error(`Account deletion failed deleting profile: ${profileDelErr.message}`);
  }

  // Step 5: Delete Supabase Auth user LAST
  const authClient = createSupabaseAuthClient();
  const { error: deleteErr } = await authClient.auth.admin.deleteUser(userId);
  if (deleteErr && !isAuthUserMissingError(deleteErr)) {
    throw new Error(`Account deletion failed removing Auth user: ${deleteErr.message}`);
  }

  logger.info({ userId }, "Completed resilient account_deletion job");
  return { deleted: true, userId };
};

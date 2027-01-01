import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { config } from "../config";
import { enqueueAccountDeletionJob } from "../jobs/queue";
import { listOwnedResumes } from "../repositories/resumeRepository";
import { asyncHandler, ApiError } from "../middleware/errorHandler";
import { getUserUsageSummary } from "../services/entitlements";
import {
  authMiddleware,
  invalidateAuthCache,
  requireUser,
  revokeAuthToken
} from "../middleware/authMiddleware";
import {
  loginLimiter,
  passwordResetLimiter,
  refreshLimiter,
  signupLimiter,
  timezoneChangeLimiter
} from "../middleware/rateLimiter";
import { createSupabaseAuthClient, supabase } from "../services/supabase/client";
import { cache } from "../services/redis/cache";

const router = Router();

const COMMON_PASSWORDS = new Set([
  "1234567890",
  "password123",
  "password1234",
  "qwerty1234",
  "qwerty12345",
  "admin12345",
  "welcome123",
  "welcome1234",
  "letmein1234",
  "interviewgpt",
  "changeme123",
  "abc1234567"
]);

export const MIN_PASSWORD_LENGTH = 12;
export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 12 characters and include uppercase, lowercase, number, and symbol.";

export const hasRequiredPasswordComplexity = (password: string): boolean =>
  password.length >= MIN_PASSWORD_LENGTH &&
  password.length <= 128 &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /[0-9]/.test(password) &&
  /[^A-Za-z0-9]/.test(password);

export const validatePasswordPolicy = (password: string, email?: string) => {
  if (!hasRequiredPasswordComplexity(password)) {
    throw new ApiError(400, PASSWORD_POLICY_MESSAGE);
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    throw new ApiError(400, "Password is too common. Choose a stronger password.");
  }
  if (/^(.)\1+$/.test(password)) {
    throw new ApiError(400, "Password cannot consist of a single repeated character.");
  }
  if (email) {
    const localPart = email.split("@")[0]?.trim().toLowerCase();
    if (localPart && localPart.length >= 4 && lower.includes(localPart)) {
      throw new ApiError(400, "Password cannot contain your email address.");
    }
  }
};

export const verifyTurnstileToken = async (
  token: string | undefined,
  remoteIp?: string,
  fetchImpl: typeof fetch = fetch
) => {
  const enabled = process.env.TURNSTILE_ENABLED === "true" || config.turnstileEnabled;
  if (!enabled) return;

  const secret = process.env.TURNSTILE_SECRET_KEY || config.turnstileSecretKey;
  if (!secret || !token?.trim()) {
    throw new ApiError(400, "CAPTCHA verification failed");
  }

  const body = new URLSearchParams({ secret, response: token.trim() });
  if (remoteIp) body.set("remoteip", remoteIp);

  const response = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    signal: AbortSignal.timeout(5000)
  }).catch(() => null);

  if (!response?.ok) {
    throw new ApiError(400, "CAPTCHA verification failed");
  }

  const parsed = (await response.json().catch(() => null)) as { success?: boolean } | null;
  if (!parsed?.success) {
    throw new ApiError(400, "CAPTCHA verification failed");
  }
};

const strongPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, PASSWORD_POLICY_MESSAGE)
  .max(128)
  .refine(hasRequiredPasswordComplexity, PASSWORD_POLICY_MESSAGE);

const signupSchema = z.object({
  email: z.string().trim().email(),
  password: strongPasswordSchema,
  fullName: z.string().trim().min(2).max(120).optional(),
  captchaToken: z.string().optional()
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128)
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email()
});

const resetPasswordSchema = z.object({
  password: strongPasswordSchema
});

const isValidTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
};

export const RESERVED_LEADERBOARD_NAMES = ["admin", "support", "staff", "interviewgpt", "moderator"] as const;

const RESERVED_WORD_REGEX = /(?:^|[^a-z0-9])(admin|support|staff|interviewgpt|moderator)(?:$|[^a-z0-9])/i;

export const validateLeaderboardDisplayName = (raw: string | null | undefined): string | null => {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  if (trimmed.length < 2 || trimmed.length > 32) {
    throw new ApiError(400, "Display name must be between 2 and 32 characters.");
  }
  if (trimmed.includes("@")) {
    throw new ApiError(400, "Display name cannot contain @ or look like an email address.");
  }
  const collapsed = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (
    RESERVED_WORD_REGEX.test(trimmed) ||
    (RESERVED_LEADERBOARD_NAMES as readonly string[]).includes(collapsed)
  ) {
    throw new ApiError(400, "That display name is reserved. Please choose another name.");
  }
  return trimmed;
};

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).nullable().optional(),
  targetRole: z.string().trim().max(120).nullable().optional(),
  targetCompanies: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  timezone: z.string().trim().min(1).max(64).refine(isValidTimeZone, "Invalid IANA timezone").optional(),
  mockReportEmailsEnabled: z.boolean().optional(),
  spacedRepetitionRemindersEnabled: z.boolean().optional(),
  leaderboardOptIn: z.boolean().optional(),
  leaderboardDisplayName: z.string().max(64).nullable().optional()
});

router.post(
  "/signup",
  signupLimiter,
  asyncHandler(async (req, res) => {
    const body = signupSchema.parse(req.body);
    validatePasswordPolicy(body.password, body.email);
    await verifyTurnstileToken(body.captchaToken, req.ip);

    const authClient = createSupabaseAuthClient();
    const allowUnverifiedDevSignup =
      process.env.ALLOW_UNVERIFIED_SIGNUP === "true" &&
      (process.env.NODE_ENV ?? config.nodeEnv) !== "production";

    if (allowUnverifiedDevSignup) {
      const { data: created, error: createError } = await authClient.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { full_name: body.fullName ?? "" }
      });

      if (createError || !created.user) {
        throw new ApiError(400, "Unable to complete registration");
      }

      await supabase.from("profiles").upsert({
        id: created.user.id,
        email: body.email,
        full_name: body.fullName ?? null
      });

      const signInClient = createSupabaseAuthClient();
      const { data: sessionData, error: signInError } = await signInClient.auth.signInWithPassword({
        email: body.email,
        password: body.password
      });

      if (signInError || !sessionData.session) {
        throw new ApiError(400, "Unable to complete registration");
      }

      return res.status(201).json({ user: sessionData.user, session: sessionData.session, firstTime: true });
    }

    const { data, error } = await authClient.auth.signUp({
      email: body.email,
      password: body.password,
      options: {
        data: { full_name: body.fullName ?? "" },
        emailRedirectTo: `${config.corsOrigin.split(",")[0].trim()}/login`
      }
    });

    if (error || !data.user) {
      throw new ApiError(400, "Unable to complete registration");
    }

    if (data.session) {
      return res.status(201).json({ user: data.user, session: data.session, firstTime: true });
    }

    return res.status(201).json({
      user: data.user,
      session: null,
      firstTime: true,
      requiresVerification: true,
      message: "Check your email to verify your account before signing in."
    });
  })
);

router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const authClient = createSupabaseAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword(body);
    if (error || !data.session || !data.user) {
      throw new ApiError(401, "Invalid email or password");
    }
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("deletion_requested_at")
      .eq("id", data.user.id)
      .maybeSingle();
    if ((profileRow as { deletion_requested_at?: string | null } | null)?.deletion_requested_at) {
      throw new ApiError(403, "Account deletion is in progress");
    }
    return res.json({ user: data.user, session: data.session });
  })
);

router.post(
  "/refresh",
  refreshLimiter,
  asyncHandler(async (req, res) => {
    const body = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
    const authClient = createSupabaseAuthClient();
    const { data, error } = await authClient.auth.refreshSession({ refresh_token: body.refreshToken });
    if (error || !data.session) {
      throw new ApiError(401, "Unable to refresh session");
    }
    const refreshUserId = data.user?.id ?? data.session.user?.id;
    if (refreshUserId) {
      const { data: profileRow } = await supabase
        .from("profiles")
        .select("deletion_requested_at")
        .eq("id", refreshUserId)
        .maybeSingle();
      if ((profileRow as { deletion_requested_at?: string | null } | null)?.deletion_requested_at) {
        throw new ApiError(403, "Account deletion is in progress");
      }
    }
    return res.json({ session: data.session });
  })
);

router.post(
  "/forgot-password",
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const body = forgotPasswordSchema.parse(req.body);
    const authClient = createSupabaseAuthClient();
    const redirectOrigin = config.corsOrigin.split(",")[0].trim();
    await authClient.auth
      .resetPasswordForEmail(body.email, { redirectTo: `${redirectOrigin}/login` })
      .catch(() => undefined);

    return res.json({
      ok: true,
      message: "If an account exists for that email, a password reset link has been sent."
    });
  })
);

router.post(
  "/reset-password",
  passwordResetLimiter,
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = resetPasswordSchema.parse(req.body);
    validatePasswordPolicy(body.password, user.email);

    const authClient = createSupabaseAuthClient();
    const { error } = await authClient.auth.admin.updateUserById(user.id, { password: body.password });
    if (error) {
      throw new ApiError(400, "Unable to update password");
    }
    revokeAuthToken(user.accessToken, user.id);
    return res.json({ ok: true, message: "Password updated successfully." });
  })
);

router.post(
  "/logout",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const token = req.user?.accessToken;
    revokeAuthToken(token, req.user?.id);
    if (token) {
      const authClient = createSupabaseAuthClient();
      await authClient.auth.admin.signOut(token).catch(() => undefined);
    }
    return res.status(204).send();
  })
);

router.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const usageSummary = await getUserUsageSummary(user);
    return res.json({
      profile: user.profile,
      user: { id: user.id, email: user.email },
      ...usageSummary
    });
  })
);

const timezoneChangeMiddleware: RequestHandler = (req, res, next) => {
  const incomingTz = typeof req.body?.timezone === "string" ? req.body.timezone.trim() : undefined;
  if (!incomingTz || incomingTz === req.user?.profile.timezone) {
    return next();
  }
  return timezoneChangeLimiter(req, res, next);
};

router.patch(
  "/me",
  authMiddleware,
  timezoneChangeMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const body = profileUpdateSchema.parse(req.body);
    const profileUpdates: Record<string, unknown> = {};

    if (body.fullName !== undefined) profileUpdates.full_name = body.fullName || null;
    if (body.targetRole !== undefined) profileUpdates.target_role = body.targetRole || null;
    if (body.targetCompanies !== undefined) profileUpdates.target_companies = body.targetCompanies;
    if (body.timezone !== undefined) profileUpdates.timezone = body.timezone;
    if (body.spacedRepetitionRemindersEnabled !== undefined) {
      profileUpdates.spaced_repetition_reminders_enabled = body.spacedRepetitionRemindersEnabled;
    }

    const existingOptIn = Boolean(
      (user.profile as { leaderboard_opt_in?: boolean | null }).leaderboard_opt_in
    );
    const existingDisplayName =
      (user.profile as { leaderboard_display_name?: string | null }).leaderboard_display_name ?? null;
    const validatedDisplayName =
      body.leaderboardDisplayName !== undefined
        ? validateLeaderboardDisplayName(body.leaderboardDisplayName)
        : undefined;
    const nextOptIn = body.leaderboardOptIn ?? existingOptIn;
    const nextDisplayName = validatedDisplayName !== undefined ? validatedDisplayName : existingDisplayName;

    if (body.leaderboardOptIn !== undefined || body.leaderboardDisplayName !== undefined) {
      if (nextOptIn && !nextDisplayName) {
        throw new ApiError(400, "A display name is required to opt in to the leaderboard.");
      }
      if (body.leaderboardOptIn !== undefined) profileUpdates.leaderboard_opt_in = nextOptIn;
      if (validatedDisplayName !== undefined) {
        profileUpdates.leaderboard_display_name = validatedDisplayName;
      }
    }

    const { data: profile, error } = Object.keys(profileUpdates).length
      ? await supabase.from("profiles").update(profileUpdates).eq("id", user.id).select("*").single()
      : await supabase.from("profiles").select("*").eq("id", user.id).single();

    if (error || !profile) throw new ApiError(500, "Failed to update profile");

    let mockReportEmailsEnabled = user.profile.mock_report_emails_enabled;
    if (body.mockReportEmailsEnabled !== undefined) {
      mockReportEmailsEnabled = body.mockReportEmailsEnabled;
      const authClient = createSupabaseAuthClient();
      const { error: metadataError } = await authClient.auth.admin.updateUserById(user.id, {
        user_metadata: {
          ...user.authMetadata,
          mock_report_emails_enabled: body.mockReportEmailsEnabled
        }
      });
      if (metadataError) throw new ApiError(500, "Failed to update email report preference");
    }

    invalidateAuthCache(user.accessToken, user.id);
    if (body.leaderboardOptIn !== undefined || body.leaderboardDisplayName !== undefined) {
      cache.clearPrefix("analytics:leaderboard");
      void cache.del("analytics:leaderboard");
    }

    return res.json({
      profile: {
        ...profile,
        mock_report_emails_enabled: mockReportEmailsEnabled
      }
    });
  })
);

router.get(
  "/me/export",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const [sessionsRes, evalRes, skillsRes, resumesRes, notifRes] = await Promise.all([
      supabase.from("sessions").select("*").eq("user_id", user.id),
      supabase.from("evaluations").select("*").eq("user_id", user.id),
      supabase.from("user_skills").select("*").eq("user_id", user.id),
      listOwnedResumes(user.id),
      supabase.from("notifications").select("*").eq("user_id", user.id)
    ]);

    res.setHeader("Content-Disposition", 'attachment; filename="interviewgpt-data-export.json"');
    return res.json({
      exportedAt: new Date().toISOString(),
      user: { id: user.id, email: user.email },
      profile: user.profile,
      sessions: sessionsRes.data ?? [],
      evaluations: evalRes.data ?? [],
      skills: skillsRes.data ?? [],
      resumes: resumesRes.data ?? [],
      notifications: notifRes.data ?? []
    });
  })
);

router.delete(
  "/me",
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);

    // 1. Mark deletion_requested_at and revoke current sessions immediately
    const { error: markErr } = await supabase
      .from("profiles")
      .update({ deletion_requested_at: new Date().toISOString() })
      .eq("id", user.id);
    if (markErr) {
      throw new ApiError(500, "Failed to schedule account deletion", markErr);
    }

    revokeAuthToken(user.accessToken, user.id);

    // 2. Enqueue resilient ordered deletion job (Stripe -> Storage -> Child Data -> Auth User)
    await enqueueAccountDeletionJob({
      userId: user.id,
      email: user.email,
      stripeCustomerId: user.profile.stripe_customer_id ?? null,
      stripeSubscriptionId: user.profile.stripe_subscription_id ?? null
    });

    return res.status(202).json({ status: "scheduled" });
  })
);

export default router;

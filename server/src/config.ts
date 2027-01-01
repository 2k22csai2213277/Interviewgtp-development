import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

const loadEnvironmentFile = () => {
  const customPath = process.env.DOTENV_CONFIG_PATH?.trim();
  if (customPath) {
    dotenv.config({ path: customPath });
    return;
  }
  if (process.env.APP_ENV?.trim().toLowerCase() === "staging") {
    dotenv.config({ path: path.resolve(process.cwd(), ".env.staging") });
    return;
  }
  // Never load local .env (which may contain live prod/Redis credentials) during unit tests.
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return;
  }
  dotenv.config();
};

loadEnvironmentFile();

const KNOWN_PROD_SUPABASE_REF = "khxolzqbchsynbnkefde";

const extractHostname = (rawUrl: string): string => {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return "";
  }
};

export const assertStagingSupabaseIsolation = (env: NodeJS.ProcessEnv = process.env): void => {
  const appEnv = (env.APP_ENV ?? "").trim().toLowerCase();
  if (appEnv !== "staging") return;

  const supabaseUrl = (env.SUPABASE_URL ?? "").trim();
  const supabaseHost = extractHostname(supabaseUrl);
  const prodUrl = (env.PROD_SUPABASE_URL ?? "").trim();
  const prodHost = prodUrl ? extractHostname(prodUrl) : "";

  if (
    supabaseUrl.toLowerCase().includes(KNOWN_PROD_SUPABASE_REF) ||
    (prodHost && supabaseHost === prodHost)
  ) {
    throw new Error(
      "Refusing to run in staging mode: SUPABASE_URL points to the production Supabase project."
    );
  }
};

const read = (env: NodeJS.ProcessEnv, key: string, fallback = "") => {
  const value = env[key];
  return value && value.trim().length > 0 ? value.trim() : fallback;
};

const rawEnvSchema = z.object({
  port: z.coerce.number().int().min(1).max(65535),
  nodeEnv: z.enum(["development", "test", "production"]),
  corsOrigin: z.string(),
  supabaseUrl: z.string(),
  supabaseServiceRoleKey: z.string(),
  supabaseJwtSecret: z.string(),
  allowUnverifiedSignup: z.boolean(),
  turnstileEnabled: z.boolean(),
  turnstileSecretKey: z.string(),
  openaiApiKey: z.string(),
  openaiModel: z.string().min(1),
  openaiScorecardModel: z.string().min(1),
  openaiEmbeddingModel: z.string().min(1),
  groqApiKey: z.string(),
  geminiUserAccessConfirmed: z.boolean(),
  geminiApiKey: z.string(),
  geminiModel: z.string().min(1),
  geminiScorecardModel: z.string().min(1),
  aiRequestTimeoutMs: z.coerce.number().int().min(1000).max(120_000),
  redisUrl: z.string(),
  stripeSecretKey: z.string(),
  stripeWebhookSecret: z.string(),
  stripeProMonthlyPriceId: z.string(),
  stripeProAnnualPriceId: z.string(),
  resendApiKey: z.string(),
  resendFromEmail: z.string().min(1),
  emailEnabled: z.boolean(),
  sentryDsn: z.string(),
  metricsToken: z.string(),
  enableApiDocs: z.boolean(),
  codeExecProvider: z.enum(["judge0", "piston", "disabled"]),
  codeExecUrl: z.string(),
  codeExecApiKey: z.string(),
  codeExecTimeoutMs: z.coerce.number().int().min(1000).max(60_000),
  codeExecMaxConcurrent: z.coerce.number().int().min(1).max(50),
  spacedRepetitionJobEnabled: z.boolean(),
  spacedRepetitionJobIntervalMs: z.coerce.number().int().min(1000),
  logFullEvalAnswerText: z.boolean()
});

export type AppConfig = z.infer<typeof rawEnvSchema>;

export const buildConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => {
  const rawEnv = read(env, "NODE_ENV", "development");
  const nodeEnv: "development" | "test" | "production" =
    rawEnv === "production" || rawEnv === "test" ? rawEnv : "development";
  const allowDevDefaults = nodeEnv === "development" || nodeEnv === "test";

  const providerRaw = read(env, "CODE_EXEC_PROVIDER", "disabled").toLowerCase();
  const codeExecProvider: "judge0" | "piston" | "disabled" =
    providerRaw === "judge0" || providerRaw === "piston" ? providerRaw : "disabled";

  return {
    port: Number(read(env, "PORT", "4000")),
    nodeEnv,
    corsOrigin: read(env, "CORS_ORIGIN", allowDevDefaults ? "http://localhost:5173" : ""),
    supabaseUrl: read(env, "SUPABASE_URL", allowDevDefaults ? "http://localhost:54321" : ""),
    supabaseServiceRoleKey: read(
      env,
      "SUPABASE_SERVICE_ROLE_KEY",
      allowDevDefaults ? "service-role-key" : ""
    ),
    supabaseJwtSecret: read(env, "SUPABASE_JWT_SECRET"),
    allowUnverifiedSignup:
      read(env, "ALLOW_UNVERIFIED_SIGNUP", "false") === "true" && nodeEnv !== "production",
    turnstileEnabled: read(env, "TURNSTILE_ENABLED", "false") === "true",
    turnstileSecretKey: read(env, "TURNSTILE_SECRET_KEY"),
    openaiApiKey: read(env, "OPENAI_API_KEY"),
    openaiModel: read(env, "OPENAI_MODEL", "gpt-4o-mini"),
    openaiScorecardModel: read(env, "OPENAI_SCORECARD_MODEL", read(env, "OPENAI_MODEL", "gpt-4o-mini")),
    openaiEmbeddingModel: read(env, "OPENAI_EMBEDDING_MODEL", "text-embedding-3-small"),
    groqApiKey: read(env, "GROQ_API_KEY"),
    geminiUserAccessConfirmed: read(env, "GEMINI_PAID_ADULT_ACCESS_CONFIRMED") === "true",
    geminiApiKey: read(env, "GEMINI_API_KEY"),
    geminiModel: read(env, "GEMINI_MODEL", "gemini-2.5-flash"),
    geminiScorecardModel: read(env, "GEMINI_SCORECARD_MODEL", read(env, "GEMINI_MODEL", "gemini-2.5-flash")),
    aiRequestTimeoutMs: Number(read(env, "AI_REQUEST_TIMEOUT_MS", "20000")),
    redisUrl: read(env, "REDIS_URL"),
    stripeSecretKey: read(env, "STRIPE_SECRET_KEY"),
    stripeWebhookSecret: read(env, "STRIPE_WEBHOOK_SECRET"),
    stripeProMonthlyPriceId: read(env, "STRIPE_PRO_MONTHLY_PRICE_ID"),
    stripeProAnnualPriceId: read(env, "STRIPE_PRO_ANNUAL_PRICE_ID"),
    resendApiKey: read(env, "RESEND_API_KEY"),
    resendFromEmail: read(env, "RESEND_FROM_EMAIL", "InterviewGPT <onboarding@resend.dev>"),
    emailEnabled: read(env, "EMAIL_ENABLED", "false") === "true",
    sentryDsn: read(env, "SENTRY_DSN"),
    metricsToken: read(env, "METRICS_TOKEN"),
    enableApiDocs: read(env, "ENABLE_API_DOCS", "false") === "true",
    codeExecProvider,
    codeExecUrl: read(env, "CODE_EXEC_URL"),
    codeExecApiKey: read(env, "CODE_EXEC_API_KEY"),
    codeExecTimeoutMs: Number(read(env, "CODE_EXEC_TIMEOUT_MS", "10000")),
    codeExecMaxConcurrent: Number(read(env, "CODE_EXEC_MAX_CONCURRENT", "5")),
    spacedRepetitionJobEnabled: read(env, "SPACED_REPETITION_JOB_ENABLED", "true") !== "false",
    spacedRepetitionJobIntervalMs: Number(
      read(env, "SPACED_REPETITION_JOB_INTERVAL_MS", String(60 * 60 * 1000))
    ),
    logFullEvalAnswerText: read(env, "LOG_FULL_EVAL_ANSWER_TEXT", "false") === "true"
  };
};

export type ServiceRole = "api" | "worker";

let cachedConfig: AppConfig | null = null;

export const validateConfig = (
  env: NodeJS.ProcessEnv = process.env,
  options: { role?: ServiceRole } = {}
): AppConfig => {
  const role: ServiceRole = options.role ?? "api";
  assertStagingSupabaseIsolation(env);
  const candidate = buildConfig(env);
  const baseParsed = rawEnvSchema.safeParse(candidate);
  const issues: string[] = [];

  if (!baseParsed.success) {
    for (const issue of baseParsed.error.issues) {
      issues.push(issue.path.join(".") || "invalid_config");
    }
  }

  if (candidate.nodeEnv === "production") {
    if (!candidate.supabaseUrl || candidate.supabaseUrl.includes("localhost")) {
      issues.push("SUPABASE_URL");
    } else {
      try {
        new URL(candidate.supabaseUrl);
      } catch {
        issues.push("SUPABASE_URL");
      }
    }

    if (!candidate.supabaseServiceRoleKey || candidate.supabaseServiceRoleKey === "service-role-key") {
      issues.push("SUPABASE_SERVICE_ROLE_KEY");
    }

    if (!candidate.groqApiKey && !candidate.geminiApiKey && !candidate.openaiApiKey) {
      issues.push("GROQ_API_KEY or GEMINI_API_KEY or OPENAI_API_KEY");
    }

    if (candidate.emailEnabled && !candidate.resendApiKey) {
      issues.push("RESEND_API_KEY");
    }

    if (role === "api") {
      if (!candidate.corsOrigin || candidate.corsOrigin.includes("localhost")) {
        issues.push("CORS_ORIGIN");
      }

      if (candidate.stripeSecretKey) {
        if (!candidate.stripeWebhookSecret) issues.push("STRIPE_WEBHOOK_SECRET");
        if (!candidate.stripeProMonthlyPriceId) issues.push("STRIPE_PRO_MONTHLY_PRICE_ID");
        if (!candidate.stripeProAnnualPriceId) issues.push("STRIPE_PRO_ANNUAL_PRICE_ID");
      }

      if (candidate.turnstileEnabled && !candidate.turnstileSecretKey) {
        issues.push("TURNSTILE_SECRET_KEY");
      }
    }
  }

  if (issues.length > 0) {
    const uniqueKeys = Array.from(new Set(issues));
    throw new Error(`Invalid or missing configuration keys: ${uniqueKeys.join(", ")}`);
  }

  if (env === process.env) {
    cachedConfig = candidate;
  }

  return candidate;
};

export const getConfig = (): AppConfig => {
  if (!cachedConfig) {
    cachedConfig = buildConfig(process.env);
  }
  return cachedConfig;
};

export const config: AppConfig = new Proxy({} as AppConfig, {
  get(_target, prop) {
    return Reflect.get(getConfig(), prop);
  },
  set(_target, prop, value) {
    return Reflect.set(getConfig(), prop, value);
  },
  ownKeys() {
    return Reflect.ownKeys(getConfig());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(getConfig(), prop);
  }
});

export const isConfigured = (key: keyof AppConfig) => {
  const value = getConfig()[key];
  return typeof value === "string" ? value.length > 0 : Boolean(value);
};

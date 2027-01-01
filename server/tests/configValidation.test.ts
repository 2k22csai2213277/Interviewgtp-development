import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import * as configModule from "../src/config";

const parseServiceEnvFromRenderYaml = (yamlText: string, serviceType: "web" | "worker", namePrefix: string) => {
  const lines = yamlText.split(/\r?\n/);
  let inTargetService = false;
  let inEnvVars = false;
  let currentKey: string | null = null;
  const env: Record<string, string> = {};

  for (const line of lines) {
    if (/^\s*-\s*type:\s*(\S+)/.test(line)) {
      if (inTargetService) break;
      currentKey = null;
      inEnvVars = false;
      inTargetService = RegExp.$1 === serviceType;
      continue;
    }
    if (!inTargetService) continue;

    if (/^\s*name:\s*(\S+)/.test(line)) {
      if (!RegExp.$1.startsWith(namePrefix)) {
        inTargetService = false;
      }
      continue;
    }

    if (/^\s*envVars:\s*$/.test(line)) {
      inEnvVars = true;
      continue;
    }

    if (inEnvVars && /^\s*-\s*key:\s*(\S+)/.test(line)) {
      currentKey = RegExp.$1;
      continue;
    }

    if (inEnvVars && currentKey && /^\s*value:\s*(.+)$/.test(line)) {
      env[currentKey] = RegExp.$1.trim().replace(/^["']|["']$/g, "");
      currentKey = null;
      continue;
    }

    if (inEnvVars && currentKey && /^\s*sync:\s*false\s*$/.test(line)) {
      if (currentKey === "SUPABASE_URL") env[currentKey] = "https://dummy-project.supabase.co";
      else if (currentKey === "STRIPE_SECRET_KEY") env[currentKey] = "";
      else if (currentKey === "REDIS_URL") env[currentKey] = "";
      else env[currentKey] = `dummy-${currentKey.toLowerCase()}`;
      currentKey = null;
    }
  }

  return env;
};

describe("production environment config validation", () => {
  it("exports validateConfig returning structured config and throws clear missing keys in production without leaking secrets", () => {
    const mod = configModule as Record<string, unknown>;
    expect(typeof mod.validateConfig).toBe("function");
    const validate = mod.validateConfig as (
      env: NodeJS.ProcessEnv,
      opts?: { role?: "api" | "worker" }
    ) => unknown;

    expect(() =>
      validate({
        NODE_ENV: "production",
        GEMINI_API_KEY: "super-secret-value-should-never-appear-in-error"
      } as NodeJS.ProcessEnv)
    ).toThrow(/SUPABASE_URL[\s\S]*SUPABASE_SERVICE_ROLE_KEY[\s\S]*CORS_ORIGIN/);

    // Verify no secret values appear in the error message
    try {
      validate({
        NODE_ENV: "production",
        SUPABASE_URL: "https://proj.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "do-not-print-this-secret",
        STRIPE_SECRET_KEY: "sk_live_secret_do_not_print",
        CORS_ORIGIN: "https://app.example.com"
      } as NodeJS.ProcessEnv);
      expect.unreachable("Expected validateConfig to throw for missing AI key and Stripe vars");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).not.toContain("do-not-print-this-secret");
      expect(msg).not.toContain("sk_live_secret_do_not_print");
      expect(msg).toMatch(/GEMINI_API_KEY|OPENAI_API_KEY/);
      expect(msg).toMatch(/STRIPE_WEBHOOK_SECRET/);
    }
  });

  it("A2: supports lazy validation without import-time crash and role-aware validation for render worker & api blueprints", async () => {
    const repoRoot = path.resolve(__dirname, "..", "..");

    // Must not throw at import time even when NODE_ENV=production and env is incomplete
    vi.resetModules();
    const prevEnv = { ...process.env };
    process.env = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
    try {
      const freshConfig = await import("../src/config");
      expect(typeof freshConfig.getConfig).toBe("function");
    } finally {
      process.env = prevEnv;
      vi.resetModules();
    }

    for (const { filename, apiName, workerName } of [
      {
        filename: "render.yaml",
        apiName: "interviewgpt-z7ns",
        workerName: "interviewgpt-worker-vaibhav1930"
      },
      {
        filename: "render.staging.yaml",
        apiName: "interviewgtp-development-2",
        workerName: "interviewgpt-worker-staging"
      }
    ]) {
      const yaml = fs.readFileSync(path.join(repoRoot, filename), "utf8");
      const workerEnv = parseServiceEnvFromRenderYaml(yaml, "worker", workerName);
      const apiEnv = parseServiceEnvFromRenderYaml(yaml, "web", apiName);
      expect(apiEnv.NODE_ENV, `${filename} api env missing NODE_ENV=production`).toBe("production");

      for (const requiredKey of [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "GEMINI_API_KEY",
        "GEMINI_MODEL",
        "OPENAI_API_KEY",
        "OPENAI_MODEL",
        "RESEND_API_KEY",
        "RESEND_FROM_EMAIL",
        "REDIS_URL",
        "SENTRY_DSN",
        "CODE_EXEC_PROVIDER"
      ]) {
        expect(workerEnv, `${filename} worker env missing ${requiredKey}`).toHaveProperty(requiredKey);
      }

      // Worker validates cleanly in production WITHOUT CORS_ORIGIN or Stripe
      expect(workerEnv.CORS_ORIGIN).toBeUndefined();
      expect(() =>
        (configModule.validateConfig as (e: NodeJS.ProcessEnv, o?: { role?: "api" | "worker" }) => unknown)(
          workerEnv as NodeJS.ProcessEnv,
          { role: "worker" }
        )
      ).not.toThrow();

      // Missing SUPABASE_SERVICE_ROLE_KEY must fail naming the key (never the value)
      const brokenWorker = { ...workerEnv, SUPABASE_SERVICE_ROLE_KEY: "" };
      expect(() =>
        (configModule.validateConfig as (e: NodeJS.ProcessEnv, o?: { role?: "api" | "worker" }) => unknown)(
          brokenWorker as NodeJS.ProcessEnv,
          { role: "worker" }
        )
      ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

      // API role passes with complete blueprint env and fails without CORS_ORIGIN
      expect(() =>
        (configModule.validateConfig as (e: NodeJS.ProcessEnv, o?: { role?: "api" | "worker" }) => unknown)(
          apiEnv as NodeJS.ProcessEnv,
          { role: "api" }
        )
      ).not.toThrow();

      const brokenApi = { ...apiEnv, CORS_ORIGIN: "" };
      expect(() =>
        (configModule.validateConfig as (e: NodeJS.ProcessEnv, o?: { role?: "api" | "worker" }) => unknown)(
          brokenApi as NodeJS.ProcessEnv,
          { role: "api" }
        )
      ).toThrow(/CORS_ORIGIN/);
    }
  });
});

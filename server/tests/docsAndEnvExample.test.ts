import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..", "..");

describe("Task 4.1: README and .env.example files", () => {
  it("provides comprehensive README.md with architecture, setup, env table, scripts, deployment, security, and runbook", () => {
    const readmePath = path.join(repoRoot, "README.md");
    expect(fs.existsSync(readmePath)).toBe(true);
    const content = fs.readFileSync(readmePath, "utf8");

    expect(content).toMatch(/mermaid|architecture/i);
    expect(content).toMatch(/setup|getting started/i);
    expect(content).toMatch(/environment variables/i);
    expect(content).toMatch(/scripts/i);
    expect(content).toMatch(/deployment/i);
    expect(content).toMatch(/security model/i);
    expect(content).toMatch(/runbook/i);
    expect(content).toMatch(/launch checklist/i);
    expect(fs.existsSync(path.join(repoRoot, "supabase/apply_migrations_013_to_018.sql"))).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, "supabase/apply_migrations_002_to_018.sql"))).toBe(true);
  });

  it("provides client/.env.example and server/.env.example with placeholders only and no live secrets", () => {
    const clientEnvPath = path.join(repoRoot, "client/.env.example");
    const serverEnvPath = path.join(repoRoot, "server/.env.example");
    expect(fs.existsSync(clientEnvPath)).toBe(true);
    expect(fs.existsSync(serverEnvPath)).toBe(true);

    const clientEnv = fs.readFileSync(clientEnvPath, "utf8");
    const serverEnv = fs.readFileSync(serverEnvPath, "utf8");

    for (const key of [
      "VITE_SUPABASE_URL=",
      "VITE_SUPABASE_ANON_KEY=",
      "VITE_API_URL=",
      "VITE_SENTRY_DSN=",
      "VITE_LEGAL_COMPANY_NAME="
    ]) {
      expect(clientEnv).toContain(key);
    }

    for (const key of [
      "PORT=",
      "NODE_ENV=",
      "CORS_ORIGIN=",
      "SUPABASE_URL=",
      "SUPABASE_SERVICE_ROLE_KEY=",
      "SUPABASE_JWT_SECRET=",
      "OPENAI_API_KEY=",
      "GEMINI_API_KEY=",
      "STRIPE_SECRET_KEY=",
      "STRIPE_WEBHOOK_SECRET=",
      "STRIPE_PRO_MONTHLY_PRICE_ID=",
      "STRIPE_PRO_ANNUAL_PRICE_ID=",
      "CODE_EXEC_PROVIDER=",
      "REDIS_URL=",
      "RESEND_API_KEY=",
      "SENTRY_DSN="
    ]) {
      expect(serverEnv).toContain(key);
    }

    for (const combined of [clientEnv, serverEnv]) {
      expect(combined).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
      expect(combined).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}\./);
      expect(combined).not.toMatch(/sk_(live|test)_[0-9A-Za-z]{16,}/);
      expect(combined).not.toMatch(/whsec_[0-9A-Za-z]{16,}/);
    }
  });
});

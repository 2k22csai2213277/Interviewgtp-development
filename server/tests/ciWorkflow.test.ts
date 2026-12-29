import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..", "..");

describe("Task 4.3: GitHub Actions CI & SQL migration check", () => {
  it("defines .github/workflows/ci.yml with Node 22, cache, lint, typecheck, test, build, audit, pgvector migrations, and Playwright", () => {
    const workflowPath = path.join(repoRoot, ".github/workflows/ci.yml");
    expect(fs.existsSync(workflowPath)).toBe(true);
    const yml = fs.readFileSync(workflowPath, "utf8");

    expect(yml).toMatch(/node-version:\s*["']?22["']?/);
    expect(yml).toMatch(/cache:\s*["']?npm["']?/);
    expect(yml).toContain("npm ci");
    expect(yml).toContain("npm run lint");
    expect(yml).toContain("npm run typecheck");
    expect(yml).toContain("npm test");
    expect(yml).toContain("npm run build");
    expect(yml).toMatch(/npm audit.*--audit-level=high/);
    expect(yml).toMatch(/pgvector\/pgvector/);
    expect(yml).toContain("supabase/migrations");
    expect(yml).toContain("rls_verification.sql");
    expect(yml).toContain("playwright test");
  });

  it("includes Supabase auth/role shim in supabase/tests/ci_bootstrap.sql for ephemeral Postgres", () => {
    const bootstrapPath = path.join(repoRoot, "supabase/tests/ci_bootstrap.sql");
    expect(fs.existsSync(bootstrapPath)).toBe(true);
    const sql = fs.readFileSync(bootstrapPath, "utf8");

    expect(sql).toMatch(/create schema if not exists auth/i);
    expect(sql).toMatch(/create table if not exists auth\.users/i);
    expect(sql).toMatch(/authenticated/i);
    expect(sql).toMatch(/service_role/i);
  });

  it("C1: defines workflow_dispatch + nightly schedule staging-live-tests job skipped on forks", () => {
    const workflowPath = path.join(repoRoot, ".github/workflows/ci.yml");
    const yml = fs.readFileSync(workflowPath, "utf8");

    expect(yml).toMatch(/workflow_dispatch:/);
    expect(yml).toMatch(/schedule:\s*\r?\n\s*-\s*cron:/);
    expect(yml).toContain("staging-live-tests:");
    expect(yml).toMatch(/environment:\s*staging/);
    expect(yml).toMatch(/!github\.event\.repository\.fork/);
    expect(yml).toContain("STAGING_SUPABASE_URL");
    expect(yml).toContain("STAGING_SUPABASE_SERVICE_ROLE_KEY");
    expect(yml).toContain("npm run test:live");
    expect(yml).toContain("job_reclaim_verification.sql");
    expect(yml).toContain("account_deletion_coverage.sql");
    expect(yml).toContain("VITE_LEGAL_COMPANY_NAME");
    expect(yml).toMatch(/COMPANY LEGAL NAME|placeholder/i);
  });
});

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..", "..");

describe("Task 4.9: Render paid plan, staging/preview blueprints, and Supabase PITR docs", () => {
  it("configures paid Render plans (no free tier), worker service, complete env vars, and preview environments", () => {
    const renderYaml = fs.readFileSync(path.join(repoRoot, "render.yaml"), "utf8");
    const stagingPath = path.join(repoRoot, "render.staging.yaml");

    expect(renderYaml).not.toMatch(/plan:\s*free/);
    expect(renderYaml).toMatch(/plan:\s*starter/);
    expect(renderYaml).toMatch(/type:\s*worker/);
    expect(renderYaml).toMatch(/previews:\s*\n\s*generation:\s*automatic/);
    expect(renderYaml).toContain("STRIPE_PRO_MONTHLY_PRICE_ID");
    expect(renderYaml).toContain("STRIPE_PRO_ANNUAL_PRICE_ID");
    expect(renderYaml).toContain("METRICS_TOKEN");
    expect(renderYaml).toContain("CODE_EXEC_PROVIDER");
    expect(renderYaml).toContain("VITE_SENTRY_DSN");

    expect(fs.existsSync(stagingPath)).toBe(true);
    const stagingYaml = fs.readFileSync(stagingPath, "utf8");
    expect(stagingYaml).toContain("staging");
    expect(stagingYaml).toContain("ENABLE_API_DOCS");
  });

  it("documents Supabase PITR and backup verification procedures in README.md", () => {
    const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
    expect(readme).toMatch(/Point-in-Time Recovery|PITR/i);
    expect(readme).toMatch(/backup/i);
    expect(readme).toMatch(/restore/i);
  });
});

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertStagingSupabaseIsolation, validateConfig } from "../src/config";

describe("Staging Supabase isolation safety guards", () => {
  it("blocks APP_ENV=staging when SUPABASE_URL targets the known production project ref", () => {
    expect(() =>
      assertStagingSupabaseIsolation({
        APP_ENV: "staging",
        SUPABASE_URL: "https://khxolzqbchsynbnkefde.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "super-secret-must-not-leak"
      })
    ).toThrow(/production Supabase project/i);

    expect(() =>
      validateConfig({
        NODE_ENV: "development",
        APP_ENV: "staging",
        SUPABASE_URL: "https://khxolzqbchsynbnkefde.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "super-secret-must-not-leak"
      })
    ).toThrow(/production Supabase project/i);
  });

  it("blocks APP_ENV=staging when SUPABASE_URL matches PROD_SUPABASE_URL hostname", () => {
    expect(() =>
      assertStagingSupabaseIsolation({
        APP_ENV: "staging",
        SUPABASE_URL: "https://custom-prod.supabase.co/rest/v1",
        PROD_SUPABASE_URL: "https://custom-prod.supabase.co"
      })
    ).toThrow(/production Supabase project/i);
  });

  it("allows distinct staging Supabase project URLs and does not interfere with non-staging modes", () => {
    expect(() =>
      assertStagingSupabaseIsolation({
        APP_ENV: "staging",
        SUPABASE_URL: "https://staging-demo-ref.supabase.co"
      })
    ).not.toThrow();

    expect(() =>
      assertStagingSupabaseIsolation({
        APP_ENV: "production",
        SUPABASE_URL: "https://khxolzqbchsynbnkefde.supabase.co"
      })
    ).not.toThrow();
  });

  it("confirms staging env files exist with placeholders only and no production project ref", () => {
    const repoRoot = path.resolve(__dirname, "..", "..");
    const serverStaging = fs.readFileSync(path.join(repoRoot, "server/.env.staging"), "utf8");
    const clientStaging = fs.readFileSync(path.join(repoRoot, "client/.env.staging"), "utf8");

    const activeLines = (content: string) =>
      content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("#"))
        .join("\n");

    const serverActive = activeLines(serverStaging);
    const clientActive = activeLines(clientStaging);

    expect(serverActive).not.toContain("khxolzqbchsynbnkefde");
    expect(clientActive).not.toContain("khxolzqbchsynbnkefde");
    expect(clientActive).not.toMatch(/SERVICE_ROLE/i);
    expect(serverActive).toContain("APP_ENV=staging");
    expect(serverActive).toContain("SUPABASE_URL=");
    expect(serverActive).toContain("SUPABASE_SERVICE_ROLE_KEY=");
    expect(clientActive).toContain("VITE_SUPABASE_URL=");
    expect(clientActive).toContain("VITE_SUPABASE_ANON_KEY=");
  });
});

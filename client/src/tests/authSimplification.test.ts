import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("Task 3.2 PKCE & direct Supabase auth single source of truth", () => {
  const clientSrc = path.resolve(__dirname, "..");

  it("configures PKCE flow instead of implicit flow in lib/supabase.ts and disables competing URL auto-exchange", () => {
    const src = fs.readFileSync(path.join(clientSrc, "lib/supabase.ts"), "utf8");
    expect(src).toMatch(/flowType:\s*["']pkce["']/);
    expect(src).toMatch(/detectSessionInUrl:\s*false/);
    expect(src).not.toMatch(/flowType:\s*["']implicit["']/);
  });

  it("uses supabase.auth directly in useAuth.ts without sending passwords through /api/auth/*", () => {
    const src = fs.readFileSync(path.join(clientSrc, "hooks/useAuth.ts"), "utf8");
    expect(src).toMatch(/supabase\.auth\.signInWithPassword/);
    expect(src).toMatch(/supabase\.auth\.signUp/);
    expect(src).not.toMatch(/\/api\/auth\/login/);
    expect(src).not.toMatch(/\/api\/auth\/signup/);
  });

  it("reads tokens from supabase.auth directly in services/api.ts without duplicate /api/auth/refresh path", () => {
    const src = fs.readFileSync(path.join(clientSrc, "services/api.ts"), "utf8");
    expect(src).toMatch(/supabase\.auth\.getSession/);
    expect(src).not.toMatch(/\/api\/auth\/refresh/);
  });
});

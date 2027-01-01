import { beforeEach, describe, expect, it } from "vitest";
import { consumePostAuthRedirect, sanitizeInternalRedirect, savePostAuthRedirect } from "../lib/authRedirect";

describe("authRedirect helper", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("preserves safe internal paths including /admin and query strings", () => {
    savePostAuthRedirect("/admin");
    expect(consumePostAuthRedirect()).toBe("/admin");
    // Cleared after consumption
    expect(consumePostAuthRedirect()).toBe("/dashboard");

    savePostAuthRedirect("/admin/audit-logs?action=admin.grant");
    expect(consumePostAuthRedirect()).toBe("/admin/audit-logs?action=admin.grant");
  });

  it("rejects open redirects, protocol-relative URLs, backslashes, and auth loops", () => {
    expect(sanitizeInternalRedirect("https://evil.example/admin")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("http://evil.example")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("//evil.example/admin")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/login")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/signup?foo=1")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/auth/callback#access_token=abc")).toBe("/dashboard");
    expect(sanitizeInternalRedirect(null)).toBe("/dashboard");
    expect(sanitizeInternalRedirect("")).toBe("/dashboard");
  });
});

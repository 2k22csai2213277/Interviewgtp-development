import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "..", "..");

describe("Task 4.8: Security headers, CSP, compression, body limits, and global rate limit", () => {
  it("sets hardened CSP, HSTS, Referrer-Policy, Permissions-Policy, compression, and global rate-limit headers", async () => {
    const { createApp } = await import("../src/app");
    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/code/languages`, {
        headers: { "Accept-Encoding": "gzip" }
      });

      expect(res.headers.get("strict-transport-security")).toMatch(/max-age=31536000/);
      expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy")).toMatch(/geolocation=\(\)/);
      expect(res.headers.get("content-security-policy")).toMatch(/default-src\s+'none'/);
      expect(res.headers.get("ratelimit-limit") || res.headers.get("x-ratelimit-limit")).toBeTruthy();

      const docsRes = await fetch(`http://127.0.0.1:${port}/api/docs`, {
        headers: { "Accept-Encoding": "gzip" }
      });
      expect(docsRes.status).toBe(200);
      expect(docsRes.headers.get("vary")).toMatch(/accept-encoding/i);

      const preflightRes = await fetch(`http://127.0.0.1:${port}/api/v1/auth/me`, {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:5173",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "authorization"
        }
      });
      expect(preflightRes.status).toBe(204);
      expect(preflightRes.headers.get("access-control-max-age")).toBe("7200");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("enforces tight per-route JSON body size limits and rejects oversized payloads with 413", async () => {
    const { createApp } = await import("../src/app");
    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const hugeAuthBody = JSON.stringify({ email: "a@b.com", password: "x".repeat(40_000) });
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: hugeAuthBody
      });
      expect(res.status).toBe(413);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("defines static host security headers (CSP, HSTS, Referrer-Policy, Permissions-Policy) in client/public/_headers and render.yaml", () => {
    const headersFile = path.join(repoRoot, "client/public/_headers");
    const renderYaml = fs.readFileSync(path.join(repoRoot, "render.yaml"), "utf8");

    expect(fs.existsSync(headersFile)).toBe(true);
    const headersText = fs.readFileSync(headersFile, "utf8");

    for (const content of [headersText, renderYaml]) {
      expect(content).toContain("Content-Security-Policy");
      expect(content).toContain("Strict-Transport-Security");
      expect(content).toContain("Referrer-Policy");
      expect(content).toContain("Permissions-Policy");
    }
  });
});

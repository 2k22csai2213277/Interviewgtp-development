import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: Request, _res: Response, next: NextFunction) => {
    req.user = {
      id: "user-1",
      email: "user@example.com",
      profile: { id: "user-1", email: "user@example.com", plan: "free", full_name: "Test User" }
    } as Request["user"];
    next();
  },
  requirePlan: () => (_req: Request, _res: Response, next: NextFunction) => next(),
  invalidateCachedUser: vi.fn(),
  warmAuthJwks: vi.fn()
}));

describe("Task 4.7: API /api/v1 versioning and zod-to-openapi /api/docs", () => {
  it("mounts API routes on both /api/v1 and /api compatibility alias", async () => {
    const { createApp } = await import("../src/app");
    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const [v1Res, legacyRes] = await Promise.all([
        fetch(`http://127.0.0.1:${port}/api/v1/code/languages`),
        fetch(`http://127.0.0.1:${port}/api/code/languages`)
      ]);

      expect(v1Res.status).toBe(200);
      expect(legacyRes.status).toBe(200);
      expect(await v1Res.json()).toEqual(await legacyRes.json());
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("serves OpenAPI spec at /api/docs when non-production and disables it in production unless explicitly enabled", async () => {
    const { config } = await import("../src/config");
    const { createApp } = await import("../src/app");
    const prevEnv = config.nodeEnv;
    const prevDocs = config.enableApiDocs;

    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      const jsonRes = await fetch(`http://127.0.0.1:${port}/api/docs/openapi.json`);
      expect(jsonRes.status).toBe(200);
      const spec = (await jsonRes.json()) as {
        openapi: string;
        info: { title: string };
        paths: Record<string, unknown>;
      };
      expect(spec.openapi).toMatch(/^3\./);
      expect(spec.info.title).toContain("InterviewGPT");
      expect(Object.keys(spec.paths)).toEqual(
        expect.arrayContaining([
          "/api/v1/sessions",
          "/api/v1/evaluate",
          "/api/v1/code/run",
          "/api/v1/stripe/create-checkout"
        ])
      );

      const htmlRes = await fetch(`http://127.0.0.1:${port}/api/docs`);
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers.get("content-type")).toMatch(/text\/html/i);

      config.nodeEnv = "production";
      config.enableApiDocs = false;
      const prodBlocked = await fetch(`http://127.0.0.1:${port}/api/docs`);
      expect(prodBlocked.status).toBe(404);

      config.enableApiDocs = true;
      const prodEnabled = await fetch(`http://127.0.0.1:${port}/api/docs/openapi.json`);
      expect(prodEnabled.status).toBe(200);
    } finally {
      config.nodeEnv = prevEnv;
      config.enableApiDocs = prevDocs;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

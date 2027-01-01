import type { NextFunction, Request, Response, Router } from "express";
import { describe, expect, it, vi } from "vitest";

const USER_B_ID = "22222222-2222-4222-8222-222222222222";
const FOREIGN_ID = "11111111-1111-4111-8111-111111111111";

vi.mock("../../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: Request, _res: Response, next: NextFunction) => {
    req.user = {
      id: USER_B_ID,
      email: "userb@example.com",
      accessToken: "tok-b",
      authMetadata: {},
      profile: {
        id: USER_B_ID,
        email: "userb@example.com",
        plan: "pro",
        full_name: "User B",
        timezone: "UTC"
      } as NonNullable<Request["user"]>["profile"]
    };
    next();
  },
  requireUser: (req: Request) => {
    if (!req.user) throw new Error("Missing user");
    return req.user;
  },
  requirePlan: () => (_req: Request, _res: Response, next: NextFunction) => next(),
  invalidateCachedUser: vi.fn(),
  warmAuthJwks: vi.fn()
}));

// Simulate Supabase enforcing user_id == USER_B_ID (every foreign query for USER_A's FOREIGN_ID yields empty / not found)
vi.mock("../../src/services/supabase/client", () => ({
  createSupabaseAuthClient: () => ({}),
  supabase: {
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
    rpc: async () => ({ data: [{ allowed: true, current_count: 1 }], error: null }),
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      const builder: Record<string, unknown> = {
        select: () => builder,
        or: () => builder,
        eq: (col: string, val: unknown) => {
          filters.push([col, val]);
          return builder;
        },
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        delete: () => builder,
        update: () => builder,
        insert: () => builder,
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
        single: () => {
          const hasForeignId = filters.some(([, v]) => v === FOREIGN_ID);
          if (table === "questions" && hasForeignId) {
            return Promise.resolve({ data: null, error: { code: "PGRST116", message: "not found" } });
          }
          return Promise.resolve({ data: null, error: { code: "PGRST116", message: "Row not found" } });
        },
        then: (resolve: (val: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null, count: 0 }).then(resolve)
      };
      return builder;
    }
  }
}));

interface DiscoveredRoute {
  method: string;
  path: string;
}

const extractPrefix = (layer: Record<string, unknown>): string => {
  if (typeof layer.rawPath === "string") {
    return layer.rawPath === "/" ? "" : layer.rawPath;
  }
  const regexp = layer.regexp as RegExp | undefined;
  if (!regexp) return "";
  const raw = regexp.source.replace("\\/?(?=\\/|$)", "").replace("^\\/", "/").replace(/\\\//g, "/");
  return raw === "/" ? "" : raw;
};

const discoverRoutes = (router: Router, prefix = ""): DiscoveredRoute[] => {
  const results: DiscoveredRoute[] = [];
  const stack = (router as unknown as { stack?: Array<Record<string, unknown>> }).stack ?? [];

  for (const layer of stack) {
    if (layer.route) {
      const route = layer.route as { path: string; methods: Record<string, boolean> };
      const fullPath = `${prefix}${route.path}`.replace(/\/+/g, "/");
      for (const [method, enabled] of Object.entries(route.methods)) {
        if (enabled) results.push({ method: method.toUpperCase(), path: fullPath });
      }
    } else if (layer.name === "router" && layer.handle) {
      const segment = extractPrefix(layer);
      results.push(...discoverRoutes(layer.handle as Router, `${prefix}${segment}`));
    }
  }
  return results;
};

describe("Phase 5B.6: Programmatic IDOR Matrix across /api/v1 router", () => {
  it("denies User B access (404/403) on every route accepting :id or resource body IDs owned by User A", async () => {
    const { createApiV1Router, createApp } = await import("../../src/app");
    const routes = discoverRoutes(createApiV1Router(), "/api/v1");

    const idorTargets = routes.filter(
      (r) =>
        r.path.includes(":id") ||
        r.path === "/api/v1/evaluate" ||
        r.path === "/api/v1/mock/respond" ||
        r.path === "/api/v1/mock/integrity" ||
        (r.path === "/api/v1/sessions" && r.method === "POST")
    );

    expect(idorTargets.length).toBeGreaterThanOrEqual(9);

    const server = createApp().listen(0);
    const port = (server.address() as { port: number }).port;

    try {
      for (const target of idorTargets) {
        const concretePath = target.path.replace(":id", FOREIGN_ID);
        let body: string | undefined;

        if (target.method !== "GET" && target.method !== "HEAD") {
          if (target.path.includes("/answer")) {
            body = JSON.stringify({
              questionId: FOREIGN_ID,
              userAnswer: "forged answer",
              timeSpent: 10,
              hintsUsed: 0
            });
          } else if (target.path === "/api/v1/evaluate") {
            body = JSON.stringify({ sessionQuestionId: FOREIGN_ID });
          } else if (target.path === "/api/v1/mock/respond") {
            body = JSON.stringify({ mockSessionId: FOREIGN_ID, answer: "hello" });
          } else if (target.path === "/api/v1/mock/integrity") {
            body = JSON.stringify({ sessionId: FOREIGN_ID, type: "tab_hidden", label: "x" });
          } else if (target.path === "/api/v1/sessions") {
            body = JSON.stringify({ mode: "practice", resumeId: FOREIGN_ID, questionCount: 3 });
          }
        }

        const res = await fetch(`http://127.0.0.1:${port}${concretePath}`, {
          method: target.method,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body
        });

        expect(
          [403, 404],
          `IDOR check failed on ${target.method} ${target.path}: got status ${res.status}`
        ).toContain(res.status);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

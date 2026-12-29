import fs from "node:fs";
import path from "node:path";
import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const selectedColumns = vi.hoisted(() => ({ profiles: "" }));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: "viewer-1",
      email: "viewer@example.com",
      accessToken: "tok",
      authMetadata: {},
      profile: { id: "viewer-1", plan: "free", timezone: "UTC" } as never
    };
    next();
  },
  requireUser: (req: express.Request) => req.user!
}));

vi.mock("../src/services/redis/cache", () => ({
  cache: {
    getJson: vi.fn(async () => null),
    setJson: vi.fn(async () => undefined),
    clearPrefix: vi.fn(),
    del: vi.fn(async () => undefined)
  }
}));

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        select: (cols: string) => {
          if (table === "profiles") selectedColumns.profiles = cols;
          return chain;
        },
        eq: () => chain,
        not: () => chain,
        gte: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        then: (resolve: (val: unknown) => unknown) => {
          if (table === "sessions") {
            return Promise.resolve(
              resolve({
                data: [
                  { user_id: "u-opted-in", overall_score: 90, completed_at: new Date().toISOString() },
                  { user_id: "u-opted-in", overall_score: 80, completed_at: new Date().toISOString() },
                  { user_id: "u-opted-out", overall_score: 95, completed_at: new Date().toISOString() },
                  { user_id: "u-bad-name", overall_score: 70, completed_at: new Date().toISOString() },
                  { user_id: "u-no-name", overall_score: 60, completed_at: new Date().toISOString() }
                ],
                error: null
              })
            );
          }
          if (table === "profiles") {
            return Promise.resolve(
              resolve({
                data: [
                  {
                    id: "u-opted-in",
                    full_name: "Priya Real Name",
                    email: "priya@secret.test",
                    leaderboard_opt_in: true,
                    leaderboard_display_name: "  Byte   Builder  "
                  },
                  {
                    id: "u-opted-out",
                    full_name: "Should Never Show",
                    email: "hidden@secret.test",
                    leaderboard_opt_in: false,
                    leaderboard_display_name: "OptedOutHandle"
                  },
                  {
                    id: "u-bad-name",
                    full_name: "Real Bad Name",
                    email: "bad@secret.test",
                    leaderboard_opt_in: true,
                    leaderboard_display_name: "leak@gmail.com"
                  },
                  {
                    id: "u-no-name",
                    full_name: "No Handle Person",
                    email: "nohandle@secret.test",
                    leaderboard_opt_in: true,
                    leaderboard_display_name: ""
                  }
                ],
                error: null
              })
            );
          }
          return Promise.resolve(resolve({ data: [], error: null }));
        }
      };
      return chain;
    }
  }
}));

import analyticsRoutes from "../src/routes/analytics";

describe("Leaderboard privacy (opt-in display names)", () => {
  beforeEach(() => {
    selectedColumns.profiles = "";
  });

  it("queries only leaderboard_opt_in/leaderboard_display_name, masks non-opted-in users, and preserves ranking/scores", async () => {
    const app = express();
    app.use("/api/analytics", analyticsRoutes);
    app.use(errorHandler);
    const server = app.listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      const res = await fetch(`${baseUrl}/api/analytics/leaderboard`);
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        entries: Array<{
          userId: string;
          name: string;
          avgScore: number;
          totalPoints: number;
          sessions: number;
        }>;
      };

      expect(selectedColumns.profiles).toBe("id, leaderboard_opt_in, leaderboard_display_name");
      expect(selectedColumns.profiles).not.toContain("full_name");
      expect(selectedColumns.profiles).not.toContain("email");

      // Ranking preserved by totalPoints descending: u-opted-in (170), u-opted-out (95), u-bad-name (70), u-no-name (60)
      expect(json.entries).toEqual([
        {
          userId: "u-opted-in",
          name: "Byte Builder",
          avgScore: 85,
          totalPoints: 170,
          sessions: 2,
          isCurrentUser: false
        },
        {
          userId: "u-opted-out",
          name: "Anonymous candidate",
          avgScore: 95,
          totalPoints: 95,
          sessions: 1,
          isCurrentUser: false
        },
        {
          userId: "u-bad-name",
          name: "Anonymous candidate",
          avgScore: 70,
          totalPoints: 70,
          sessions: 1,
          isCurrentUser: false
        },
        {
          userId: "u-no-name",
          name: "Anonymous candidate",
          avgScore: 60,
          totalPoints: 60,
          sessions: 1,
          isCurrentUser: false
        }
      ]);

      const serialized = JSON.stringify(json);
      expect(serialized).not.toContain("Priya Real Name");
      expect(serialized).not.toContain("Should Never Show");
      expect(serialized).not.toContain("OptedOutHandle");
      expect(serialized).not.toContain("secret.test");
      expect(serialized).not.toContain("@");
    } finally {
      server.close();
    }
  });

  it("verifies migration 019 aligns with 003 column-level grants and owner RLS policy", () => {
    const m003 = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/003_security_hardening.sql"),
      "utf8"
    );
    const m019 = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/019_leaderboard_privacy.sql"),
      "utf8"
    );

    expect(m003).toMatch(/revoke update on public\.profiles from authenticated, anon/i);
    expect(m003).toMatch(/using\s*\(\s*auth\.uid\(\)\s*=\s*id/i);
    expect(m019).toMatch(/leaderboard_opt_in boolean not null default false/i);
    expect(m019).toMatch(/profiles_leaderboard_opt_in_requires_name_check/i);
    expect(m019).toMatch(/grant update \(leaderboard_opt_in, leaderboard_display_name\)\s+on public\.profiles to authenticated/i);
    expect(m019).not.toMatch(/grant update\s+on public\.profiles/i);
    expect(m019).not.toMatch(/drop policy|create policy|alter policy/i);
    expect(m019).toMatch(/notify pgrst,\s*'reload schema'/i);
  });
});

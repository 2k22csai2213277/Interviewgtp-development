import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";

const mockProfile = vi.hoisted(() => ({
  current: {
    id: "u-1",
    email: "alex@example.com",
    full_name: "Alex Rivera",
    plan: "free",
    timezone: "UTC",
    mock_report_emails_enabled: true,
    spaced_repetition_reminders_enabled: false,
    leaderboard_opt_in: false,
    leaderboard_display_name: null as string | null
  }
}));
const lastUpdate = vi.hoisted(() => ({
  payload: null as Record<string, unknown> | null,
  eqCol: null as string | null,
  eqVal: null as unknown
}));
const clearPrefixMock = vi.hoisted(() => vi.fn());
const delMock = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    req.user = {
      id: mockProfile.current.id,
      email: mockProfile.current.email,
      accessToken: "tok",
      authMetadata: {},
      profile: mockProfile.current as never
    };
    next();
  },
  invalidateAuthCache: vi.fn(),
  requireUser: (req: express.Request) => req.user!,
  revokeAuthToken: vi.fn()
}));

vi.mock("../src/services/redis/cache", () => ({
  cache: {
    getJson: vi.fn(async () => null),
    setJson: vi.fn(async () => undefined),
    clearPrefix: clearPrefixMock,
    del: delMock
  }
}));

vi.mock("../src/services/supabase/client", () => ({
  createSupabaseAuthClient: vi.fn(),
  supabase: {
    from: () => ({
      update: (payload: Record<string, unknown>) => {
        lastUpdate.payload = payload;
        return {
          eq: (col: string, val: unknown) => {
            lastUpdate.eqCol = col;
            lastUpdate.eqVal = val;
            return {
              select: () => ({
                single: async () => ({ data: { ...mockProfile.current, ...payload }, error: null })
              })
            };
          }
        };
      },
      select: () => ({
        eq: () => ({
          single: async () => ({ data: mockProfile.current, error: null })
        })
      })
    })
  }
}));

import authRoutes, { validateLeaderboardDisplayName } from "../src/routes/auth";

const makeApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use(errorHandler);
  return app;
};

describe("Leaderboard display name validation & authorization", () => {
  beforeEach(() => {
    lastUpdate.payload = null;
    lastUpdate.eqCol = null;
    lastUpdate.eqVal = null;
    clearPrefixMock.mockClear();
    delMock.mockClear();
    mockProfile.current = {
      id: "u-1",
      email: "alex@example.com",
      full_name: "Alex Rivera",
      plan: "free",
      timezone: "UTC",
      mock_report_emails_enabled: true,
      spaced_repetition_reminders_enabled: false,
      leaderboard_opt_in: false,
      leaderboard_display_name: null
    };
  });

  it("trims and normalizes whitespace on valid display names and converts blank strings to null", () => {
    expect(validateLeaderboardDisplayName("  Alex_Dev  ")).toBe("Alex_Dev");
    expect(validateLeaderboardDisplayName("  Byte   Builder  ")).toBe("Byte Builder");
    expect(validateLeaderboardDisplayName("   ")).toBeNull();
    expect(validateLeaderboardDisplayName(null)).toBeNull();
    // Words that merely contain a reserved substring should be allowed
    expect(validateLeaderboardDisplayName("BadmintonPro")).toBe("BadmintonPro");
  });

  it("rejects @, short/long names, and reserved words (including obfuscated variants)", () => {
    expect(() => validateLeaderboardDisplayName("alex@example.com")).toThrow(/@/);
    expect(() => validateLeaderboardDisplayName("A")).toThrow(/2 and 32/);
    expect(() => validateLeaderboardDisplayName("x".repeat(33))).toThrow(/2 and 32/);

    for (const bad of [
      "admin",
      "Admin",
      "a.d.m.i.n",
      "support_team",
      "Support",
      "staff",
      "interviewgpt",
      "Interview GPT",
      "Site Moderator"
    ]) {
      expect(() => validateLeaderboardDisplayName(bad), `expected ${bad} to be rejected`).toThrow(/reserved/i);
    }
  });

  it("PATCH /api/auth/me handles opt-in, opt-out, invalid names, cache invalidation, and ignores spoofed user/plan fields", async () => {
    const server = makeApp().listen(0);
    const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

    try {
      // Opt in without display name -> 400
      const noNameRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leaderboardOptIn: true })
      });
      expect(noNameRes.status).toBe(400);
      expect(lastUpdate.payload).toBeNull();

      // Reserved word -> 400
      const reservedRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leaderboardOptIn: true, leaderboardDisplayName: "InterviewGPT Admin" })
      });
      expect(reservedRes.status).toBe(400);

      // Email-like -> 400
      const emailRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leaderboardOptIn: true, leaderboardDisplayName: "me@gmail.com" })
      });
      expect(emailRes.status).toBe(400);

      // Valid opt-in with spoofed id & plan -> strictly updates authenticated user's own leaderboard columns only
      const okRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "victim-user-999",
          user_id: "victim-user-999",
          plan: "pro",
          leaderboardOptIn: true,
          leaderboardDisplayName: "  Byte   Builder  "
        })
      });
      expect(okRes.status).toBe(200);
      expect(lastUpdate.eqCol).toBe("id");
      expect(lastUpdate.eqVal).toBe("u-1");
      expect(lastUpdate.payload).toEqual({
        leaderboard_opt_in: true,
        leaderboard_display_name: "Byte Builder"
      });
      expect(clearPrefixMock).toHaveBeenCalledWith("analytics:leaderboard");
      expect(delMock).toHaveBeenCalledWith("analytics:leaderboard");

      // Opting out works cleanly even with cleared display name
      mockProfile.current.leaderboard_opt_in = true;
      mockProfile.current.leaderboard_display_name = "Byte Builder";
      lastUpdate.payload = null;
      const optOutRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leaderboardOptIn: false, leaderboardDisplayName: "   " })
      });
      expect(optOutRes.status).toBe(200);
      expect(lastUpdate.payload).toEqual({
        leaderboard_opt_in: false,
        leaderboard_display_name: null
      });

      // Normal profile update omitting leaderboard fields must NOT touch the new columns (safe pre-migration 019)
      lastUpdate.payload = null;
      const normalRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fullName: "Alex Updated", targetRole: "Staff Engineer" })
      });
      expect(normalRes.status).toBe(200);
      expect(lastUpdate.payload).toEqual({
        full_name: "Alex Updated",
        target_role: "Staff Engineer"
      });
      expect(lastUpdate.payload).not.toHaveProperty("leaderboard_opt_in");
      expect(lastUpdate.payload).not.toHaveProperty("leaderboard_display_name");
    } finally {
      server.close();
    }
  });
});

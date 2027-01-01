import { createHmac } from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { errorHandler } from "../src/middleware/errorHandler";
import { authMiddleware } from "../src/middleware/authMiddleware";
import authRoutes, { verifyTurnstileToken } from "../src/routes/auth";

const deletedTables: string[] = [];

vi.mock("../src/services/supabase/client", () => {
  const mockAuthClient = {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: null }, error: { message: "Invalid", status: 401 } })),
      signInWithPassword: vi.fn(async () => ({
        data: { user: null, session: null },
        error: { message: "Invalid login credentials from supabase internal", status: 400, __isAuthError: true }
      })),
      signUp: vi.fn(async () => ({
        data: { user: { id: "u-new", email: "new@example.com" }, session: null },
        error: null
      })),
      admin: {
        createUser: vi.fn(async () => ({ data: { user: null }, error: { message: "Already exists internal" } })),
        deleteUser: vi.fn(async () => {
          deletedTables.push("auth.users");
          return { error: null };
        }),
        signOut: vi.fn(async () => ({ error: null }))
      },
      resetPasswordForEmail: vi.fn(async () => ({ error: null }))
    }
  };
  return {
    supabase: {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ error: null })
        })
      },
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            order: async () => ({ data: [], error: null }),
            maybeSingle: async () => ({
              data: { id: "22222222-2222-4222-8222-222222222222", deletion_requested_at: "2026-12-20T00:00:00Z" },
              error: null
            }),
            single: async () => ({
              data: { id: "11111111-1111-4111-8111-111111111111", email: "u@example.com", plan: "free" },
              error: null
            })
          })
        }),
        delete: () => ({
          eq: async () => {
            deletedTables.push(table);
            return { error: null };
          },
          or: () => ({
            neq: async () => ({ error: null }),
            then: (resolve: (v: { error: null }) => void) => Promise.resolve({ error: null }).then(resolve)
          })
        }),
        upsert: () => ({
          select: () => {
            const p = Promise.resolve({ data: [{ id: "job-1" }], error: null });
            return Object.assign(p, {
              single: async () => ({ data: null, error: null })
            });
          }
        }),
        update: () => ({
          eq: () => {
            const p = Promise.resolve({ error: null });
            return Object.assign(p, {
              select: () => ({
                single: async () => ({
                  data: {
                    id: "11111111-1111-4111-8111-111111111111",
                    email: "u@example.com",
                    plan: "free",
                    timezone: "Asia/Kolkata"
                  },
                  error: null
                })
              })
            });
          }
        })
      })
    },
    createSupabaseAuthClient: () => mockAuthClient
  };
});

const signHs256Jwt = (payload: Record<string, unknown>, secret: string) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
};

const startAuthApp = () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.get("/protected", authMiddleware, (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe("auth & JWT hardening", () => {
  beforeEach(() => {
    delete process.env.SUPABASE_JWT_SECRET;
    config.supabaseUrl = "https://proj.supabase.co";
    (config as Record<string, unknown>).supabaseJwtSecret = "";
  });

  it("render.yaml uses SUPABASE_JWT_SECRET sync:false and never generateValue JWT_SECRET", () => {
    const renderYaml = fs.readFileSync(path.resolve(__dirname, "../../render.yaml"), "utf8");
    expect(renderYaml).not.toMatch(/key:\s*JWT_SECRET\b/);
    expect(renderYaml).not.toMatch(/generateValue:\s*true/);
    expect(renderYaml).toMatch(/key:\s*SUPABASE_JWT_SECRET\b/);
  });

  it("rejects HS256 token when SUPABASE_JWT_SECRET is not configured", async () => {
    const token = signHs256Jwt(
      {
        sub: "11111111-1111-4111-8111-111111111111",
        email: "u@example.com",
        role: "authenticated",
        aud: "authenticated",
        iss: "https://proj.supabase.co/auth/v1",
        exp: Math.floor(Date.now() / 1000) + 300
      },
      "some-secret"
    );

    const { server, baseUrl } = startAuthApp();
    try {
      const res = await fetch(`${baseUrl}/protected`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      expect(res.status).toBe(401);
    } finally {
      server.close();
    }
  });

  it("rejects JWT with wrong issuer, audience, or role, and accepts valid iss/aud/role", async () => {
    process.env.SUPABASE_JWT_SECRET = "super-strong-test-secret-key-12345";
    (config as Record<string, unknown>).supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET;

    const { server, baseUrl } = startAuthApp();
    try {
      const badIss = signHs256Jwt(
        {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "u@example.com",
          role: "authenticated",
          aud: "authenticated",
          iss: "https://evil.example/auth/v1",
          exp: Math.floor(Date.now() / 1000) + 300
        },
        process.env.SUPABASE_JWT_SECRET
      );
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${badIss}` } })).status).toBe(401);

      const badAud = signHs256Jwt(
        {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "u@example.com",
          role: "authenticated",
          aud: "wrong-aud",
          iss: "https://proj.supabase.co/auth/v1",
          exp: Math.floor(Date.now() / 1000) + 300
        },
        process.env.SUPABASE_JWT_SECRET
      );
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${badAud}` } })).status).toBe(401);

      const badRole = signHs256Jwt(
        {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "u@example.com",
          role: "anon",
          aud: "authenticated",
          iss: "https://proj.supabase.co/auth/v1",
          exp: Math.floor(Date.now() / 1000) + 300
        },
        process.env.SUPABASE_JWT_SECRET
      );
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${badRole}` } })).status).toBe(401);

      const valid = signHs256Jwt(
        {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "u@example.com",
          role: "authenticated",
          aud: "authenticated",
          iss: "https://proj.supabase.co/auth/v1",
          exp: Math.floor(Date.now() / 1000) + 300
        },
        process.env.SUPABASE_JWT_SECRET
      );
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${valid}` } })).status).toBe(200);
    } finally {
      server.close();
    }
  });

  it("enforces min 12-char complex password & common-password denylist and returns generic error bodies", async () => {
    const { server, baseUrl } = startAuthApp();
    try {
      const shortPw = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "a@example.com", password: "Abc12345!", fullName: "Test User" })
      });
      expect(shortPw.status).toBe(400);

      const lowComplexityPw = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "a@example.com", password: "lowercaseonly123", fullName: "Test User" })
      });
      expect(lowComplexityPw.status).toBe(400);

      const commonPw = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "a@example.com", password: "password1234", fullName: "Test User" })
      });
      expect(commonPw.status).toBe(400);

      const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.10" },
        body: JSON.stringify({ email: "victim@example.com", password: "WrongPassword123!" })
      });
      expect(badLogin.status).toBe(401);
      const body = (await badLogin.json()) as Record<string, unknown>;
      expect(body.error).toBe("Invalid email or password");
      expect(body.details).toBeUndefined();
    } finally {
      server.close();
    }
  });

  it("rate limits repeated login attempts with 429 after threshold", async () => {
    const { server, baseUrl } = startAuthApp();
    try {
      let lastStatus = 0;
      for (let i = 0; i < 12; i += 1) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Forwarded-For": "198.51.100.77" },
          body: JSON.stringify({ email: "bruteforce@example.com", password: "WrongPassword123!" })
        });
        lastStatus = res.status;
      }
      expect(lastStatus).toBe(429);
    } finally {
      server.close();
    }
  });

  it("verifies Turnstile CAPTCHA when enabled, revokes tokens on logout, and returns generic forgot-password response", async () => {
    process.env.TURNSTILE_ENABLED = "true";
    process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
    try {
      await expect(verifyTurnstileToken(undefined, "127.0.0.1")).rejects.toMatchObject({ statusCode: 400 });
      await expect(
        verifyTurnstileToken("valid-captcha", "127.0.0.1", async () => new Response(JSON.stringify({ success: true })))
      ).resolves.toBeUndefined();
    } finally {
      delete process.env.TURNSTILE_ENABLED;
      delete process.env.TURNSTILE_SECRET_KEY;
    }

    process.env.SUPABASE_JWT_SECRET = "super-strong-test-secret-key-12345";
    (config as Record<string, unknown>).supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET;
    const token = signHs256Jwt(
      {
        sub: "11111111-1111-4111-8111-111111111111",
        email: "u@example.com",
        role: "authenticated",
        aud: "authenticated",
        iss: "https://proj.supabase.co/auth/v1",
        exp: Math.floor(Date.now() / 1000) + 300
      },
      process.env.SUPABASE_JWT_SECRET
    );

    const { server, baseUrl } = startAuthApp();
    try {
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
      expect(
        (
          await fetch(`${baseUrl}/api/auth/me`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ timezone: "Asia/Kolkata" })
          })
        ).status
      ).toBe(200);
      // PATCH /api/auth/me must evict cached profile without revoking the user's active JWT.
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
      expect(
        (await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } })).status
      ).toBe(204);
      expect((await fetch(`${baseUrl}/protected`, { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);

      const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.88" },
        body: JSON.stringify({ email: "anyone@example.com" })
      });
      expect(forgotRes.status).toBe(200);

      deletedTables.length = 0;
      const deleteToken = signHs256Jwt(
        {
          sub: "22222222-2222-4222-8222-222222222222",
          email: "u2@example.com",
          role: "authenticated",
          aud: "authenticated",
          iss: "https://proj.supabase.co/auth/v1",
          exp: Math.floor(Date.now() / 1000) + 300
        },
        process.env.SUPABASE_JWT_SECRET!
      );
      const delRes = await fetch(`${baseUrl}/api/auth/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${deleteToken}` }
      });
      expect(delRes.status).toBe(202);
      const { runAccountDeletionJob } = await import("../src/jobs/accountDeletion");
      await runAccountDeletionJob({
        userId: "22222222-2222-4222-8222-222222222222",
        email: "u2@example.com"
      });
      expect(deletedTables).toContain("evaluations");
      expect(deletedTables).toContain("user_skills");
      expect(deletedTables).toContain("ai_evaluation_logs");
      expect(deletedTables).toContain("leaderboard_weekly");
      expect(deletedTables).toContain("profiles");
      expect(deletedTables.at(-1)).toBe("auth.users");
    } finally {
      server.close();
    }
  });
});

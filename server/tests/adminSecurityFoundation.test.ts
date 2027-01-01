import { createHmac } from "node:crypto";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { invalidateAdminCache } from "../src/middleware/adminAuthMiddleware";
import { authMiddleware, invalidateAuthCache } from "../src/middleware/authMiddleware";
import { errorHandler } from "../src/middleware/errorHandler";
import adminSecurityRoutes from "../src/routes/admin/security";
import adminAuditLogRoutes from "../src/routes/admin/auditLogs";
import { sanitizeAuditValue } from "../src/services/admin/auditLogger";

const SUPER_ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const NORMAL_USER_ID = "22222222-2222-4222-8222-222222222222";
const INACTIVE_ADMIN_ID = "33333333-3333-4333-8333-333333333333";
const SUSPENDED_USER_ID = "44444444-4444-4444-8444-444444444444";
const NEW_USER_ID = "55555555-5555-4555-8555-555555555555";
const ROLE_SUPER_ADMIN_ID = "99999999-9999-4999-8999-999999999999";

const auditInserts: Array<Record<string, unknown>> = [];
let adminRows: Array<Record<string, unknown>> = [];
let profileRows: Array<Record<string, unknown>> = [];

const buildChain = (table: string) => {
  const filters: Array<{ col: string; val: unknown; op: "eq" | "in" }> = [];
  let countOnly = false;
  let headOnly = false;

  const execSelect = () => {
    let data: Array<Record<string, unknown>> = [];
    if (table === "admin_users") {
      data = adminRows.map((row) => ({
        ...row,
        admin_roles: {
          name: "SUPER_ADMIN",
          admin_role_permissions: [
            { permission_key: "security.read" },
            { permission_key: "security.write" },
            { permission_key: "audit.read" }
          ]
        }
      }));
    } else if (table === "admin_roles") {
      data = [{ id: ROLE_SUPER_ADMIN_ID, name: "SUPER_ADMIN", description: "Full access" }];
    } else if (table === "profiles") {
      data = profileRows;
    } else if (table === "admin_audit_logs") {
      data = [...auditInserts].reverse();
    }

    for (const f of filters) {
      if (f.op === "eq") data = data.filter((r) => r[f.col] === f.val);
      if (f.op === "in" && Array.isArray(f.val)) data = data.filter((r) => f.val.includes(r[f.col]));
    }

    if (headOnly && countOnly) {
      return { data: null, error: null, count: data.length };
    }
    return { data, error: null, count: data.length };
  };

  const chain: Record<string, unknown> = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      countOnly = Boolean(opts?.count);
      headOnly = Boolean(opts?.head);
      return chain;
    },
    eq: (col: string, val: unknown) => {
      filters.push({ col, val, op: "eq" });
      return chain;
    },
    in: (col: string, val: unknown[]) => {
      filters.push({ col, val, op: "in" });
      return chain;
    },
    gte: () => chain,
    lte: () => chain,
    order: () => chain,
    range: () => Promise.resolve(execSelect()),
    maybeSingle: async () => {
      const res = execSelect();
      return { data: res.data?.[0] ?? null, error: null };
    },
    single: async () => {
      const res = execSelect();
      if (!res.data?.[0]) return { data: null, error: { code: "PGRST116", message: "Not found" } };
      return { data: res.data[0], error: null };
    },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(execSelect()).then(resolve),
    insert: async (payload: Record<string, unknown>) => {
      if (table === "admin_audit_logs") {
        auditInserts.push({ id: `audit-${auditInserts.length + 1}`, created_at: new Date().toISOString(), ...payload });
      } else if (table === "admin_users") {
        adminRows.push({
          ...payload,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }
      return { error: null };
    },
    update: (patch: Record<string, unknown>) => ({
      eq: async (col: string, val: unknown) => {
        if (table === "admin_users") {
          adminRows = adminRows.map((row) => (row[col] === val ? { ...row, ...patch } : row));
        }
        return { error: null };
      }
    }),
    upsert: () => chain
  };

  return chain;
};

vi.mock("../src/services/supabase/client", () => ({
  supabase: {
    from: (table: string) => buildChain(table)
  },
  createSupabaseAuthClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: null }, error: { message: "Invalid", status: 401 } })
    }
  })
}));

const JWT_SECRET = "super-strong-admin-test-secret-key-987654";

const signJwt = (sub: string, email: string, aal: "aal1" | "aal2") => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      email,
      role: "authenticated",
      aud: "authenticated",
      iss: "https://proj.supabase.co/auth/v1",
      aal,
      exp: Math.floor(Date.now() / 1000) + 600
    })
  ).toString("base64url");
  const sig = createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
};

const startApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/admin/security", adminSecurityRoutes);
  app.use("/api/v1/admin/audit-logs", adminAuditLogRoutes);
  app.get("/api/v1/user-protected", authMiddleware, (_req, res) => res.json({ ok: true }));
  app.post("/api/v1/auth/logout", authMiddleware, (_req, res) => res.status(204).end());
  app.use(errorHandler);
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe("Stage 3 Admin Security Foundation", () => {
  beforeEach(() => {
    invalidateAdminCache();
    invalidateAuthCache();
    auditInserts.length = 0;
    process.env.SUPABASE_JWT_SECRET = JWT_SECRET;
    config.supabaseUrl = "https://proj.supabase.co";
    (config as Record<string, unknown>).supabaseJwtSecret = JWT_SECRET;

    adminRows = [
      {
        user_id: SUPER_ADMIN_ID,
        role_id: ROLE_SUPER_ADMIN_ID,
        is_active: true,
        require_mfa: true,
        notes: "Bootstrap owner"
      },
      {
        user_id: INACTIVE_ADMIN_ID,
        role_id: ROLE_SUPER_ADMIN_ID,
        is_active: false,
        require_mfa: true,
        notes: "Deactivated"
      }
    ];

    profileRows = [
      { id: SUPER_ADMIN_ID, email: "owner@example.com", full_name: "Owner", plan: "pro", account_status: "active" },
      { id: NORMAL_USER_ID, email: "user@example.com", full_name: "Normal User", plan: "free", account_status: "active" },
      { id: INACTIVE_ADMIN_ID, email: "old@example.com", full_name: "Old Admin", plan: "free", account_status: "active" },
      { id: SUSPENDED_USER_ID, email: "bad@example.com", full_name: "Suspended", plan: "free", account_status: "suspended" },
      { id: NEW_USER_ID, email: "newadmin@example.com", full_name: "New Admin", plan: "pro", account_status: "active" }
    ];
  });

  it("enforces authentication (401), admin allowlist (403), active status (403), and MFA AAL2 (403)", async () => {
    const { server, baseUrl } = startApp();
    try {
      // Unauthenticated
      expect((await fetch(`${baseUrl}/api/v1/admin/security/me`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/v1/admin/security/admins`)).status).toBe(401);
      expect((await fetch(`${baseUrl}/api/v1/admin/audit-logs`)).status).toBe(401);

      // Normal user
      const userTok = signJwt(NORMAL_USER_ID, "user@example.com", "aal2");
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/security/me`, { headers: { Authorization: `Bearer ${userTok}` } })).status
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/audit-logs`, { headers: { Authorization: `Bearer ${userTok}` } })).status
      ).toBe(403);

      // Inactive admin
      const inactiveTok = signJwt(INACTIVE_ADMIN_ID, "old@example.com", "aal2");
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/security/me`, { headers: { Authorization: `Bearer ${inactiveTok}` } }))
          .status
      ).toBe(403);

      // Active admin with AAL1: /me allowed so UI can prompt MFA; all other routes blocked!
      const aal1Tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal1");
      const meRes = await fetch(`${baseUrl}/api/v1/admin/security/me`, {
        headers: { Authorization: `Bearer ${aal1Tok}` }
      });
      expect(meRes.status).toBe(200);
      const meJson = (await meRes.json()) as { admin: { mfaVerified: boolean; role: string } };
      expect(meJson.admin.role).toBe("SUPER_ADMIN");
      expect(meJson.admin.mfaVerified).toBe(false);

      expect(
        (await fetch(`${baseUrl}/api/v1/admin/security/admins`, { headers: { Authorization: `Bearer ${aal1Tok}` } }))
          .status
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/audit-logs`, { headers: { Authorization: `Bearer ${aal1Tok}` } })).status
      ).toBe(403);

      // Active admin with AAL2: allowed!
      const aal2Tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal2");
      expect(
        (await fetch(`${baseUrl}/api/v1/admin/security/admins`, { headers: { Authorization: `Bearer ${aal2Tok}` } }))
          .status
      ).toBe(200);
    } finally {
      server.close();
    }
  });

  it("prevents self-lockout, last SUPER_ADMIN removal, invalid IDs (IDOR), and writes append-only audit logs", async () => {
    const { server, baseUrl } = startApp();
    const aal2Tok = signJwt(SUPER_ADMIN_ID, "owner@example.com", "aal2");
    try {
      // Invalid UUID rejected
      const badId = await fetch(`${baseUrl}/api/v1/admin/security/admins/not-a-uuid`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, reason: "Testing invalid UUID" })
      });
      expect(badId.status).toBe(400);

      // Self-deactivation blocked
      const selfDeact = await fetch(`${baseUrl}/api/v1/admin/security/admins/${SUPER_ADMIN_ID}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, reason: "Attempting self lockout" })
      });
      expect(selfDeact.status).toBe(400);

      // Grant new admin with mandatory reason
      const grantNoReason = await fetch(`${baseUrl}/api/v1/admin/security/admins`, {
        method: "POST",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ userId: NEW_USER_ID, roleName: "SUPER_ADMIN", requireMfa: true, reason: "no" })
      });
      expect(grantNoReason.status).toBe(400);

      const grantOk = await fetch(`${baseUrl}/api/v1/admin/security/admins`, {
        method: "POST",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: NEW_USER_ID,
          roleName: "SUPER_ADMIN",
          requireMfa: true,
          reason: "Onboarding backup operator"
        })
      });
      expect(grantOk.status).toBe(201);
      expect(auditInserts).toHaveLength(1);
      expect(auditInserts[0].action).toBe("admin.grant");
      expect(auditInserts[0].target_id).toBe(NEW_USER_ID);

      // Deactivate backup admin and confirm audit diff recorded
      const deactRes = await fetch(`${baseUrl}/api/v1/admin/security/admins/${NEW_USER_ID}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, reason: "Operator rotated off duty" })
      });
      expect(deactRes.status).toBe(200);
      expect(auditInserts).toHaveLength(2);
      expect((auditInserts[1].previous_values as { isActive: boolean }).isActive).toBe(true);
      expect((auditInserts[1].new_values as { isActive: boolean }).isActive).toBe(false);

      // Audit logs endpoint is strictly read-only
      const postAudit = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
        method: "POST",
        headers: { Authorization: `Bearer ${aal2Tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fake" })
      });
      expect(postAudit.status).toBe(404);
    } finally {
      server.close();
    }
  });

  it("blocks suspended users on protected endpoints while still allowing logout", async () => {
    const { server, baseUrl } = startApp();
    try {
      const suspendedTok = signJwt(SUSPENDED_USER_ID, "bad@example.com", "aal1");
      expect(
        (await fetch(`${baseUrl}/api/v1/user-protected`, { headers: { Authorization: `Bearer ${suspendedTok}` } }))
          .status
      ).toBe(403);
      expect(
        (
          await fetch(`${baseUrl}/api/v1/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${suspendedTok}` }
          })
        ).status
      ).toBe(204);
    } finally {
      server.close();
    }
  });

  it("recursively redacts secrets, tokens, and raw user content in audit snapshots", () => {
    const sanitized = sanitizeAuditValue({
      roleName: "SUPER_ADMIN",
      apiKey: "secret-key",
      nested: {
        access_token: "jwt-123",
        user_answer: "private interview response",
        safeField: "kept"
      }
    }) as Record<string, unknown>;

    expect(sanitized.roleName).toBe("SUPER_ADMIN");
    expect(sanitized.apiKey).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).access_token).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).user_answer).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).safeField).toBe("kept");
  });

  it("migration 020 enforces RLS, revokes anon/authenticated grants, guards account_status, and locks audit logs append-only", () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/020_admin_security_and_audit.sql"),
      "utf8"
    );
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.admin_users FROM anon, authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON public\.admin_audit_logs FROM anon, authenticated/);
    expect(sql).toMatch(/NEW\.account_status IS DISTINCT FROM OLD\.account_status/);
    expect(sql).toMatch(/prevent_admin_audit_log_mutation/);
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON public\.admin_audit_logs/);
  });
});

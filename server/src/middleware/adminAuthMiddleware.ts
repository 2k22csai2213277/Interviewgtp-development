import type { Request, RequestHandler } from "express";
import { supabase } from "../services/supabase/client";
import type { AdminContext } from "../types";
import { ApiError } from "./errorHandler";

const ADMIN_CACHE_TTL_MS = 30_000;

interface CachedAdmin {
  context: Omit<AdminContext, "aal" | "mfaVerified">;
  expiresAt: number;
}

const adminCache = new Map<string, CachedAdmin>();

export const invalidateAdminCache = (userId?: string) => {
  if (userId) {
    adminCache.delete(userId);
    return;
  }
  adminCache.clear();
};

/**
 * Extracts the Authenticator Assurance Level (`aal`) claim from an ALREADY-verified JWT.
 * Never call this on an unverified token — `authMiddleware` must run first.
 */
export const extractVerifiedJwtAal = (token: string): string | null => {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { aal?: unknown };
    return typeof payload.aal === "string" ? payload.aal : null;
  } catch {
    return null;
  }
};

interface AdminUserRow {
  user_id: string;
  role_id: string;
  is_active: boolean;
  require_mfa: boolean;
  admin_roles?:
    | {
        name?: string;
        admin_role_permissions?: Array<{ permission_key?: string }>;
      }
    | Array<{
        name?: string;
        admin_role_permissions?: Array<{ permission_key?: string }>;
      }>
    | null;
}

const loadAdminRecord = async (
  userId: string,
  email: string
): Promise<Omit<AdminContext, "aal" | "mfaVerified"> | null> => {
  const cached = adminCache.get(userId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.context;
  }

  const { data, error } = await supabase
    .from("admin_users")
    .select(
      "user_id, role_id, is_active, require_mfa, admin_roles(name, admin_role_permissions(permission_key))"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new ApiError(503, "Admin authorization service temporarily unavailable");
  }

  const row = data as AdminUserRow | null;
  if (!row || !row.is_active) {
    adminCache.delete(userId);
    return null;
  }

  const roleObj = Array.isArray(row.admin_roles) ? row.admin_roles[0] : row.admin_roles;
  const roleName = roleObj?.name ?? "";
  const permissions = (roleObj?.admin_role_permissions ?? [])
    .map((entry) => entry.permission_key)
    .filter((key): key is string => typeof key === "string" && key.length > 0);

  if (!roleName) {
    return null;
  }

  const context: Omit<AdminContext, "aal" | "mfaVerified"> = {
    userId: row.user_id,
    email,
    roleId: row.role_id,
    roleName,
    permissions,
    isActive: row.is_active,
    requireMfa: Boolean(row.require_mfa)
  };

  adminCache.set(userId, { context, expiresAt: Date.now() + ADMIN_CACHE_TTL_MS });
  return context;
};

export const requireAdmin: RequestHandler = async (req, _res, next) => {
  try {
    if (!req.user?.id || !req.user.accessToken) {
      throw new ApiError(401, "Authentication required");
    }

    const baseAdmin = await loadAdminRecord(req.user.id, req.user.email);
    if (!baseAdmin) {
      throw new ApiError(403, "Forbidden");
    }

    const aal = extractVerifiedJwtAal(req.user.accessToken);
    const mfaVerified = aal === "aal2";

    req.admin = {
      ...baseAdmin,
      aal,
      mfaVerified
    };

    next();
  } catch (error) {
    next(error);
  }
};

export const requireMfaAal2: RequestHandler = (req, _res, next) => {
  const admin = req.admin;
  if (!admin) {
    return next(new ApiError(403, "Forbidden"));
  }
  if (admin.requireMfa && !admin.mfaVerified) {
    return next(
      new ApiError(403, "Multi-factor authentication (AAL2) required", { code: "ADMIN_MFA_REQUIRED" })
    );
  }
  return next();
};

export const requirePermission =
  (permissionKey: string): RequestHandler =>
  (req, _res, next) => {
    const admin = req.admin;
    if (!admin || !admin.isActive) {
      return next(new ApiError(403, "Forbidden"));
    }
    if (!admin.permissions.includes(permissionKey)) {
      return next(new ApiError(403, "Insufficient administrative permission"));
    }
    return next();
  };

export const requireAdminContext = (req: Request): AdminContext => {
  if (!req.admin) {
    throw new ApiError(403, "Forbidden");
  }
  return req.admin;
};

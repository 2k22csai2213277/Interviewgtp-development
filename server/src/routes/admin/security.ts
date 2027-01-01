import { Router } from "express";
import { z } from "zod";
import {
  invalidateAdminCache,
  requireAdmin,
  requireAdminContext,
  requireMfaAal2,
  requirePermission
} from "../../middleware/adminAuthMiddleware";
import { authMiddleware, invalidateAuthCache } from "../../middleware/authMiddleware";
import { ApiError, asyncHandler } from "../../middleware/errorHandler";
import { adminMutationLimiter, adminReadLimiter } from "../../middleware/rateLimiter";
import { writeAdminAuditLog } from "../../services/admin/auditLogger";
import { supabase } from "../../services/supabase/client";

const router = Router();

const uuidSchema = z.string().uuid("Invalid identifier");

const grantAdminSchema = z.object({
  userId: z.string().uuid("Valid user ID required"),
  roleName: z.string().trim().min(2).max(60),
  requireMfa: z.boolean().default(true),
  notes: z.string().trim().max(300).optional(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const updateAdminSchema = z.object({
  roleName: z.string().trim().min(2).max(60).optional(),
  isActive: z.boolean().optional(),
  requireMfa: z.boolean().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500)
});

const countActiveSuperAdmins = async (): Promise<number> => {
  const { data: roleRow } = await supabase
    .from("admin_roles")
    .select("id")
    .eq("name", "SUPER_ADMIN")
    .maybeSingle();

  const roleId = (roleRow as { id?: string } | null)?.id;
  if (!roleId) return 0;

  const { count, error } = await supabase
    .from("admin_users")
    .select("user_id", { count: "exact", head: true })
    .eq("role_id", roleId)
    .eq("is_active", true);

  if (error) {
    throw new ApiError(500, "Failed to verify active Super Admin count");
  }
  return count ?? 0;
};

// Always allowed for an active admin even before AAL2 so the UI can prompt MFA enrollment/verification.
router.get(
  "/me",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const admin = requireAdminContext(req);
    return res.json({
      admin: {
        userId: admin.userId,
        email: admin.email,
        role: admin.roleName,
        permissions: admin.permissions,
        requireMfa: admin.requireMfa,
        aal: admin.aal,
        mfaVerified: admin.mfaVerified
      }
    });
  })
);

router.get(
  "/admins",
  adminReadLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("security.read"),
  asyncHandler(async (_req, res) => {
    const [adminsRes, rolesRes] = await Promise.all([
      supabase
        .from("admin_users")
        .select("user_id, role_id, is_active, require_mfa, notes, created_at, updated_at, admin_roles(name)")
        .order("created_at", { ascending: true }),
      supabase.from("admin_roles").select("id, name, description").order("name", { ascending: true })
    ]);

    if (adminsRes.error) {
      throw new ApiError(500, "Failed to load admin accounts", adminsRes.error);
    }

    const rows = (adminsRes.data ?? []) as Array<{
      user_id: string;
      role_id: string;
      is_active: boolean;
      require_mfa: boolean;
      notes: string | null;
      created_at: string;
      updated_at: string;
      admin_roles?: { name?: string } | Array<{ name?: string }> | null;
    }>;

    const userIds = rows.map((r) => r.user_id);
    const profilesMap = new Map<string, { email: string; full_name: string | null }>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", userIds);
      for (const p of (profiles ?? []) as Array<{ id: string; email: string; full_name: string | null }>) {
        profilesMap.set(p.id, { email: p.email, full_name: p.full_name });
      }
    }

    const items = rows.map((row) => {
      const roleObj = Array.isArray(row.admin_roles) ? row.admin_roles[0] : row.admin_roles;
      const profile = profilesMap.get(row.user_id);
      return {
        userId: row.user_id,
        email: profile?.email ?? "",
        fullName: profile?.full_name ?? null,
        roleId: row.role_id,
        roleName: roleObj?.name ?? "UNKNOWN",
        isActive: row.is_active,
        requireMfa: row.require_mfa,
        notes: row.notes,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      };
    });

    return res.json({
      items,
      total: items.length,
      roles: rolesRes.data ?? []
    });
  })
);

router.post(
  "/admins",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("security.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const body = grantAdminSchema.parse(req.body);

    const [roleRes, userRes, existingRes] = await Promise.all([
      supabase.from("admin_roles").select("id, name").eq("name", body.roleName).maybeSingle(),
      supabase.from("profiles").select("id, email").eq("id", body.userId).maybeSingle(),
      supabase.from("admin_users").select("user_id, is_active").eq("user_id", body.userId).maybeSingle()
    ]);

    const role = roleRes.data as { id: string; name: string } | null;
    if (!role) {
      throw new ApiError(400, "Unknown admin role");
    }
    if (!userRes.data) {
      throw new ApiError(404, "Target user profile not found");
    }
    if (existingRes.data) {
      throw new ApiError(409, "User already has an admin record");
    }

    const newRecord = {
      user_id: body.userId,
      role_id: role.id,
      is_active: true,
      require_mfa: body.requireMfa,
      notes: body.notes ?? null,
      created_by: actor.userId
    };

    const { error: insertErr } = await supabase.from("admin_users").insert(newRecord);
    if (insertErr) {
      throw new ApiError(500, "Failed to grant admin role", insertErr);
    }

    invalidateAdminCache(body.userId);
    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "admin.grant",
      targetResource: "admin_users",
      targetId: body.userId,
      reason: body.reason,
      previousValues: null,
      newValues: {
        roleName: role.name,
        isActive: true,
        requireMfa: body.requireMfa,
        notes: body.notes ?? null
      },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.status(201).json({ ok: true, userId: body.userId, roleName: role.name });
  })
);

router.patch(
  "/admins/:userId",
  adminMutationLimiter,
  authMiddleware,
  requireAdmin,
  requireMfaAal2,
  requirePermission("security.write"),
  asyncHandler(async (req, res) => {
    const actor = requireAdminContext(req);
    const targetUserId = uuidSchema.parse(req.params.userId);
    const body = updateAdminSchema.parse(req.body);

    const { data: existingData, error: fetchErr } = await supabase
      .from("admin_users")
      .select("user_id, role_id, is_active, require_mfa, notes, admin_roles(name)")
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (fetchErr) {
      throw new ApiError(500, "Failed to load target admin record", fetchErr);
    }

    const existing = existingData as {
      user_id: string;
      role_id: string;
      is_active: boolean;
      require_mfa: boolean;
      notes: string | null;
      admin_roles?: { name?: string } | Array<{ name?: string }> | null;
    } | null;

    if (!existing) {
      throw new ApiError(404, "Admin account not found");
    }

    const prevRoleObj = Array.isArray(existing.admin_roles) ? existing.admin_roles[0] : existing.admin_roles;
    const prevRoleName = prevRoleObj?.name ?? "";

    let nextRoleId = existing.role_id;
    let nextRoleName = prevRoleName;
    if (body.roleName && body.roleName !== prevRoleName) {
      const { data: roleRow } = await supabase
        .from("admin_roles")
        .select("id, name")
        .eq("name", body.roleName)
        .maybeSingle();
      if (!roleRow) {
        throw new ApiError(400, "Unknown admin role");
      }
      nextRoleId = (roleRow as { id: string }).id;
      nextRoleName = (roleRow as { name: string }).name;
    }

    const nextIsActive = body.isActive ?? existing.is_active;
    const nextRequireMfa = body.requireMfa ?? existing.require_mfa;
    const nextNotes = body.notes === undefined ? existing.notes : body.notes;

    // Prevent self-lockout and removing the last active SUPER_ADMIN.
    if (targetUserId === actor.userId && (!nextIsActive || nextRoleName !== prevRoleName)) {
      throw new ApiError(400, "You cannot deactivate or demote your own administrator account.");
    }
    if (
      prevRoleName === "SUPER_ADMIN" &&
      existing.is_active &&
      (!nextIsActive || nextRoleName !== "SUPER_ADMIN")
    ) {
      const activeCount = await countActiveSuperAdmins();
      if (activeCount <= 1) {
        throw new ApiError(400, "Cannot deactivate or demote the last active SUPER_ADMIN.");
      }
    }

    const { error: updateErr } = await supabase
      .from("admin_users")
      .update({
        role_id: nextRoleId,
        is_active: nextIsActive,
        require_mfa: nextRequireMfa,
        notes: nextNotes,
        updated_at: new Date().toISOString()
      })
      .eq("user_id", targetUserId);

    if (updateErr) {
      throw new ApiError(500, "Failed to update admin account", updateErr);
    }

    invalidateAdminCache(targetUserId);
    invalidateAuthCache(undefined, targetUserId);

    await writeAdminAuditLog({
      adminUserId: actor.userId,
      action: "admin.update",
      targetResource: "admin_users",
      targetId: targetUserId,
      reason: body.reason,
      previousValues: {
        roleName: prevRoleName,
        isActive: existing.is_active,
        requireMfa: existing.require_mfa,
        notes: existing.notes
      },
      newValues: {
        roleName: nextRoleName,
        isActive: nextIsActive,
        requireMfa: nextRequireMfa,
        notes: nextNotes
      },
      requestId: typeof req.id === "string" ? req.id : null
    });

    return res.json({
      ok: true,
      userId: targetUserId,
      roleName: nextRoleName,
      isActive: nextIsActive,
      requireMfa: nextRequireMfa
    });
  })
);

export default router;

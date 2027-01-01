import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldPlus, UserCog } from "lucide-react";
import toast from "react-hot-toast";
import { useAdminContext } from "../../components/admin/AdminGuard";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService, type AdminAccountItem } from "../../services/admin";

export default function AdminSecurity() {
  const actor = useAdminContext();
  const queryClient = useQueryClient();
  const canWrite = actor.permissions.includes("security.write");

  const [grantOpen, setGrantOpen] = useState(false);
  const [grantUserId, setGrantUserId] = useState("");
  const [grantRole, setGrantRole] = useState("SUPER_ADMIN");
  const [grantRequireMfa, setGrantRequireMfa] = useState(true);
  const [grantNotes, setGrantNotes] = useState("");
  const [grantReason, setGrantReason] = useState("");

  const [editTarget, setEditTarget] = useState<AdminAccountItem | null>(null);
  const [editRole, setEditRole] = useState("SUPER_ADMIN");
  const [editActive, setEditActive] = useState(true);
  const [editRequireMfa, setEditRequireMfa] = useState(true);
  const [editReason, setEditReason] = useState("");

  const adminsQuery = useQuery({
    queryKey: ["admin", "security", "admins"],
    queryFn: adminService.listAdmins,
    staleTime: 15_000
  });

  const grantMutation = useMutation({
    mutationFn: adminService.grantAdmin,
    onSuccess: async () => {
      toast.success("Administrator access granted and audited.");
      setGrantOpen(false);
      setGrantUserId("");
      setGrantNotes("");
      setGrantReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    }
  });

  const updateMutation = useMutation({
    mutationFn: (vars: {
      userId: string;
      roleName: string;
      isActive: boolean;
      requireMfa: boolean;
      reason: string;
    }) =>
      adminService.updateAdmin(vars.userId, {
        roleName: vars.roleName,
        isActive: vars.isActive,
        requireMfa: vars.requireMfa,
        reason: vars.reason
      }),
    onSuccess: async () => {
      toast.success("Administrator account updated and audited.");
      setEditTarget(null);
      setEditReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    }
  });

  const openEditModal = (item: AdminAccountItem) => {
    setEditTarget(item);
    setEditRole(item.roleName);
    setEditActive(item.isActive);
    setEditRequireMfa(item.requireMfa);
    setEditReason("");
  };

  const handleGrantSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (grantReason.trim().length < 5) {
      toast.error("Please provide a reason (at least 5 characters).");
      return;
    }
    grantMutation.mutate({
      userId: grantUserId.trim(),
      roleName: grantRole,
      requireMfa: grantRequireMfa,
      notes: grantNotes.trim() || undefined,
      reason: grantReason.trim()
    });
  };

  const handleEditSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editReason.trim().length < 5) {
      toast.error("Please provide a reason (at least 5 characters).");
      return;
    }
    updateMutation.mutate({
      userId: editTarget.userId,
      roleName: editRole,
      isActive: editActive,
      requireMfa: editRequireMfa,
      reason: editReason.trim()
    });
  };

  const items = adminsQuery.data?.items ?? [];
  const roles = adminsQuery.data?.roles ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Admin Accounts</h1>
          <p className="mt-1 text-sm text-muted">
            Explicit server-side allowlist. All changes require a reason and are permanently logged.
          </p>
        </div>

        {canWrite ? (
          <Button type="button" onClick={() => setGrantOpen(true)}>
            <ShieldPlus className="h-4 w-4" aria-hidden="true" />
            Grant admin access
          </Button>
        ) : null}
      </div>

      <DataState
        isLoading={adminsQuery.isLoading}
        isError={adminsQuery.isError}
        error={adminsQuery.error}
        errorTitle="Unable to load admin accounts"
        onRetry={() => void adminsQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: UserCog,
          title: "No admin accounts found",
          description: "Provision the initial SUPER_ADMIN using the documented SQL bootstrap.",
          actionLabel: "Refresh",
          onAction: () => void adminsQuery.refetch()
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">Administrator</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">MFA</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {items.map((item) => (
                    <tr key={item.userId} className="hover:bg-surface-muted/40">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-ink">{item.fullName || item.email || item.userId}</p>
                        <p className="text-xs text-muted">{item.email}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="indigo">{item.roleName}</Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={item.isActive ? "emerald" : "red"}>
                          {item.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={item.requireMfa ? "emerald" : "amber"}>
                          {item.requireMfa ? "Required" : "Optional"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-muted">{formatDate(item.createdAt)}</td>
                      <td className="px-5 py-3.5 text-right">
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(item)}
                          >
                            Manage
                          </Button>
                        ) : (
                          <span className="text-xs text-subtle">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </DataState>

      {/* Grant Admin Modal */}
      <Modal open={grantOpen} title="Grant administrator access" onClose={() => setGrantOpen(false)}>
        <form className="space-y-4" onSubmit={handleGrantSubmit}>
          <Input
            label="Target user UUID"
            required
            placeholder="00000000-0000-0000-0000-000000000000"
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
          />
          <label className="block text-sm font-semibold text-ink">
            Role
            <select
              value={grantRole}
              onChange={(e) => setGrantRole(e.target.value)}
              className="mt-1.5 block h-11 w-full rounded-lg border border-border-default bg-surface px-3 text-sm font-normal text-ink"
            >
              {(roles.length > 0 ? roles : [{ id: "default", name: "SUPER_ADMIN", description: "" }]).map(
                (r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                )
              )}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={grantRequireMfa}
              onChange={(e) => setGrantRequireMfa(e.target.checked)}
              className="h-4 w-4 rounded border-border-default"
            />
            Require MFA (AAL2) on every admin request
          </label>
          <Input
            label="Notes (optional)"
            maxLength={300}
            value={grantNotes}
            onChange={(e) => setGrantNotes(e.target.value)}
          />
          <Input
            label="Audit reason (required, min 5 chars)"
            required
            minLength={5}
            maxLength={500}
            placeholder="Why is this user being granted admin access?"
            value={grantReason}
            onChange={(e) => setGrantReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGrantOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={grantMutation.isPending}>
              Confirm grant
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Admin Modal */}
      <Modal
        open={Boolean(editTarget)}
        title="Manage administrator account"
        onClose={() => setEditTarget(null)}
      >
        {editTarget ? (
          <form className="space-y-4" onSubmit={handleEditSubmit}>
            <p className="text-sm text-muted">
              Target: <strong className="text-ink">{editTarget.email || editTarget.userId}</strong>
            </p>
            <label className="block text-sm font-semibold text-ink">
              Role
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value)}
                className="mt-1.5 block h-11 w-full rounded-lg border border-border-default bg-surface px-3 text-sm font-normal text-ink"
              >
                {(roles.length > 0 ? roles : [{ id: "default", name: "SUPER_ADMIN", description: "" }]).map(
                  (r) => (
                    <option key={r.name} value={r.name}>
                      {r.name}
                    </option>
                  )
                )}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="h-4 w-4 rounded border-border-default"
              />
              Account active
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={editRequireMfa}
                onChange={(e) => setEditRequireMfa(e.target.checked)}
                className="h-4 w-4 rounded border-border-default"
              />
              Require MFA (AAL2)
            </label>
            <Input
              label="Audit reason (required, min 5 chars)"
              required
              minLength={5}
              maxLength={500}
              placeholder="Explain why this change is needed"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateMutation.isPending}>
                Save changes
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

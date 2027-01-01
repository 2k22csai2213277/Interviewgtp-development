import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Users } from "lucide-react";
import toast from "react-hot-toast";
import { AdminPageHeader, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Modal } from "../../components/ui/Modal";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService, type AdminUserListItem } from "../../services/admin";

const PAGE_SIZE = 20;

export default function AdminUsers() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [plan, setPlan] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedUser, setSelectedUser] = useState<AdminUserListItem | null>(null);
  const [actionModal, setActionModal] = useState<{
    action: "suspend" | "restrict" | "reactivate";
    user: AdminUserListItem;
  } | null>(null);
  const [quotaResetUser, setQuotaResetUser] = useState<AdminUserListItem | null>(null);

  const usersQuery = useQuery({
    queryKey: ["admin", "users", search, plan, status, offset],
    queryFn: () =>
      adminService.listUsers({
        limit: PAGE_SIZE,
        offset,
        q: search.trim() || undefined,
        plan: plan || undefined,
        status: status || undefined
      }),
    staleTime: 15_000
  });

  const detailQuery = useQuery({
    queryKey: ["admin", "users", "detail", selectedUser?.id],
    queryFn: () => adminService.getUserDetail(selectedUser!.id),
    enabled: Boolean(selectedUser)
  });

  const statusMutation = useMutation({
    mutationFn: (v: { userId: string; action: "suspend" | "restrict" | "reactivate"; reason: string }) =>
      adminService.updateUserStatus(v.userId, v.action, v.reason),
    onSuccess: async () => {
      toast.success("Account status updated and audited.");
      setActionModal(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    }
  });

  const quotaMutation = useMutation({
    mutationFn: (v: { userId: string; reason: string }) =>
      adminService.resetUserQuota(v.userId, "evaluations_daily", v.reason),
    onSuccess: async () => {
      toast.success("Daily evaluation quota reset and audited.");
      setQuotaResetUser(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    }
  });

  const items = usersQuery.data?.items ?? [];
  const total = usersQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="User Management"
        description="Search accounts, inspect safe metadata/usage summaries, manage account status, and reset quotas."
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Search by email or name..."
            className="h-10 w-full rounded-lg border border-border-default bg-surface pl-9 pr-3 text-sm text-ink"
          />
        </div>
        <select
          aria-label="Filter by plan"
          value={plan}
          onChange={(e) => {
            setPlan(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
          <option value="enterprise">Enterprise</option>
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="restricted">Restricted</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <DataState
        isLoading={usersQuery.isLoading}
        isError={usersQuery.isError}
        error={usersQuery.error}
        errorTitle="Unable to load users"
        onRetry={() => void usersQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: Users,
          title: "No matching users",
          description: "Try clearing your search or filters.",
          actionLabel: "Reset filters",
          onAction: () => {
            setSearch("");
            setPlan("");
            setStatus("");
            setOffset(0);
          }
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">User</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3">Last Active</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {items.map((u) => {
                    const acctStatus = u.account_status ?? "active";
                    return (
                      <tr key={u.id} className="hover:bg-surface-muted/40">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink">{u.full_name || u.email}</p>
                          <p className="text-xs text-muted">{u.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={u.plan === "free" ? "gray" : "indigo"}>{u.plan}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            tone={
                              acctStatus === "active"
                                ? "emerald"
                                : acctStatus === "restricted"
                                  ? "amber"
                                  : "red"
                            }
                          >
                            {acctStatus}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-muted">{formatDate(u.created_at)}</td>
                        <td className="px-4 py-3 text-muted">{formatDate(u.last_active_date ?? null)}</td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedUser(u)}
                            >
                              View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setQuotaResetUser(u)}
                            >
                              Reset quota
                            </Button>
                            {acctStatus === "active" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onClick={() => setActionModal({ action: "suspend", user: u })}
                              >
                                Suspend
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                onClick={() => setActionModal({ action: "reactivate", user: u })}
                              >
                                Reactivate
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {total > PAGE_SIZE ? (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </DataState>

      <Modal
        open={Boolean(selectedUser)}
        title={selectedUser?.full_name || selectedUser?.email || "User details"}
        onClose={() => setSelectedUser(null)}
      >
        {detailQuery.isLoading ? (
          <div className="space-y-2 py-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : detailQuery.data ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted p-3 text-xs">
              <div>
                <p className="text-subtle">Email</p>
                <p className="font-semibold text-ink">{detailQuery.data.profile.email}</p>
              </div>
              <div>
                <p className="text-subtle">Plan / Status</p>
                <p className="font-semibold text-ink">
                  {detailQuery.data.profile.plan} · {detailQuery.data.profile.account_status ?? "active"}
                </p>
              </div>
              <div>
                <p className="text-subtle">Recent Sessions</p>
                <p className="font-semibold text-ink">{detailQuery.data.recentSessions.length}</p>
              </div>
              <div>
                <p className="text-subtle">Resumes (metadata only)</p>
                <p className="font-semibold text-ink">{detailQuery.data.resumesMeta.length}</p>
              </div>
            </div>
            <p className="text-xs text-subtle">
              Raw resumes, interview transcripts, tokens, and secrets are intentionally redacted here.
            </p>
          </div>
        ) : null}
      </Modal>

      <AdminReasonModal
        open={Boolean(actionModal)}
        title={
          actionModal?.action === "suspend"
            ? "Suspend user account"
            : actionModal?.action === "restrict"
              ? "Restrict user account"
              : "Reactivate user account"
        }
        description={`Target: ${actionModal?.user.email ?? ""}. Their active JWT cache will be invalidated immediately.`}
        confirmVariant={actionModal?.action === "reactivate" ? "primary" : "danger"}
        confirmLabel={actionModal?.action === "reactivate" ? "Reactivate" : "Confirm"}
        loading={statusMutation.isPending}
        onClose={() => setActionModal(null)}
        onConfirm={(reason) => {
          if (!actionModal) return;
          statusMutation.mutate({ userId: actionModal.user.id, action: actionModal.action, reason });
        }}
      />

      <AdminReasonModal
        open={Boolean(quotaResetUser)}
        title="Reset daily evaluation quota"
        description={`Reset today's UTC evaluations_daily counter for ${quotaResetUser?.email ?? ""}.`}
        confirmLabel="Reset quota"
        loading={quotaMutation.isPending}
        onClose={() => setQuotaResetUser(null)}
        onConfirm={(reason) => {
          if (!quotaResetUser) return;
          quotaMutation.mutate({ userId: quotaResetUser.id, reason });
        }}
      />
    </div>
  );
}

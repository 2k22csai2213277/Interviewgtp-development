import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Trophy } from "lucide-react";
import toast from "react-hot-toast";
import { AdminPageHeader, AdminPendingBanner, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

export default function AdminLeaderboard() {
  const queryClient = useQueryClient();
  const [resetTarget, setResetTarget] = useState<{ id: string; label: string } | null>(null);

  const lbQuery = useQuery({
    queryKey: ["admin", "leaderboard"],
    queryFn: () => adminService.leaderboard(),
    staleTime: 15_000
  });

  const resetMutation = useMutation({
    mutationFn: (v: { profileId: string; reason: string }) =>
      adminService.resetLeaderboardName(v.profileId, v.reason),
    onSuccess: async () => {
      toast.success("Display name cleared and user opted out.");
      setResetTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "leaderboard"] });
    }
  });

  const entries = lbQuery.data?.entries ?? [];
  const reports = lbQuery.data?.reports ?? [];
  const reportsPending = lbQuery.data ? !lbQuery.data.reportsAvailable : false;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Leaderboard Moderation"
        description="Moderate opted-in public display names. Admins can reset a display name and opt a user out, never force opt-in."
      />

      {reportsPending ? <AdminPendingBanner migration="023" /> : null}

      <DataState
        isLoading={lbQuery.isLoading}
        isError={lbQuery.isError}
        error={lbQuery.error}
        errorTitle="Unable to load leaderboard entries"
        onRetry={() => void lbQuery.refetch()}
        isEmpty={entries.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: Trophy,
          title: "No opted-in leaderboard profiles",
          description: "Users must explicitly opt in before appearing publicly.",
          actionLabel: "Refresh",
          onAction: () => void lbQuery.refetch()
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">Public Display Name</th>
                    <th className="px-4 py-3">Account Email</th>
                    <th className="px-4 py-3">Streak</th>
                    <th className="px-4 py-3">Privacy</th>
                    <th className="px-5 py-3 text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-surface-muted/40">
                      <td className="px-5 py-3 font-semibold text-ink">
                        {entry.leaderboard_display_name || "—"}
                      </td>
                      <td className="px-4 py-3 text-muted">{entry.email}</td>
                      <td className="px-4 py-3 text-ink">{entry.streak_days}d</td>
                      <td className="px-4 py-3">
                        <Badge tone={entry.leaderboard_opt_in ? "emerald" : "gray"}>
                          {entry.leaderboard_opt_in ? "Opted in" : "Opted out"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setResetTarget({
                              id: entry.id,
                              label: entry.leaderboard_display_name || entry.email
                            })
                          }
                        >
                          Reset & opt out
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </DataState>

      <Card className="border-border-default bg-surface shadow-card">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <Flag className="h-4 w-4 text-accent-text" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-ink">Moderation Reports Queue</h2>
          </div>
          {reportsPending ? (
            <p className="text-sm text-muted">
              Report queue will activate once draft migration{" "}
              <strong>023_admin_moderation_and_support.sql</strong> is applied.
            </p>
          ) : reports.length === 0 ? (
            <p className="text-sm text-muted">No leaderboard reports are currently queued.</p>
          ) : (
            <div className="divide-y divide-border-default">
              {reports.map((report) => (
                <div
                  key={report.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-ink">{report.reported_name}</p>
                    <p className="text-xs text-muted">
                      {report.reason} · {formatDate(report.created_at)}
                    </p>
                  </div>
                  <Badge tone={report.status === "open" ? "amber" : "emerald"}>{report.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AdminReasonModal
        open={Boolean(resetTarget)}
        title="Reset display name & opt out"
        description={`Clears leaderboard_display_name and sets leaderboard_opt_in=false for "${resetTarget?.label ?? ""}".`}
        confirmVariant="danger"
        confirmLabel="Reset & opt out"
        loading={resetMutation.isPending}
        onClose={() => setResetTarget(null)}
        onConfirm={(reason) => {
          if (!resetTarget) return;
          resetMutation.mutate({ profileId: resetTarget.id, reason });
        }}
      />
    </div>
  );
}

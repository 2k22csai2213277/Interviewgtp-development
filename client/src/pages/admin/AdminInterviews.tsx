import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, MessageSquare, ShieldCheck } from "lucide-react";
import { AdminMetricCard, AdminPageHeader } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

const PAGE_SIZE = 20;

export default function AdminInterviews() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [mode, setMode] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);

  const overviewQuery = useQuery({
    queryKey: ["admin", "interviews", "overview", range],
    queryFn: () => adminService.interviewsOverview(range),
    staleTime: 20_000
  });

  const listQuery = useQuery({
    queryKey: ["admin", "interviews", "list", mode, status, offset],
    queryFn: () =>
      adminService.listInterviews({
        limit: PAGE_SIZE,
        offset,
        mode: mode || undefined,
        status: status || undefined
      }),
    staleTime: 20_000
  });

  const ov = overviewQuery.data;
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Interview Management"
        description="Operational metrics and session metadata. Candidate transcripts and uploaded resumes are redacted by design."
        actions={
          <select
            aria-label="Interview overview range"
            value={range}
            onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
            className="h-9 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
        }
      />

      <div className="flex items-start gap-2 rounded-xl border border-border-default bg-surface-muted/60 px-4 py-2.5 text-xs text-muted">
        <ShieldCheck
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        <span>
          Privacy boundary active: raw interview transcripts and resume contents are never returned by this
          API.
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminMetricCard
          label="Total Sessions"
          value={ov?.totalSessions ?? "—"}
          hint={ov ? `Active: ${ov.activeSessions} · Abandoned: ${ov.abandonedSessions}` : "Loading…"}
          icon={MessageSquare}
          tone="indigo"
        />
        <AdminMetricCard
          label="Completed"
          value={ov?.completedSessions ?? "—"}
          hint={
            ov && ov.totalSessions > 0
              ? `${Math.round((ov.completedSessions / ov.totalSessions) * 100)}% completion`
              : "—"
          }
          icon={CheckCircle2}
          tone="emerald"
        />
        <AdminMetricCard
          label="Failed Evaluations"
          value={ov?.failedEvaluations ?? "—"}
          hint={ov ? `of ${ov.totalEvaluations} total evaluations` : "Loading…"}
          icon={AlertTriangle}
          tone={(ov?.failedEvaluations ?? 0) > 0 ? "red" : "emerald"}
        />
        <AdminMetricCard
          label="Avg Processing"
          value={ov ? `${ov.avgProcessingMs} ms` : "—"}
          hint="Evaluation latency"
          icon={Clock}
          tone="indigo"
        />
      </div>

      {ov ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="border-border-default bg-surface shadow-card">
            <CardContent className="p-5">
              <h2 className="font-display text-sm font-bold text-ink">Sessions by Mode</h2>
              <div className="mt-3 space-y-2">
                {ov.byMode.length === 0 ? (
                  <p className="text-xs text-muted">No sessions in selected range.</p>
                ) : (
                  ov.byMode.map((row) => (
                    <div key={row.mode} className="flex items-center justify-between text-sm">
                      <span className="capitalize text-ink">{row.mode}</span>
                      <Badge tone="indigo">{row.count}</Badge>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
          <Card className="border-border-default bg-surface shadow-card">
            <CardContent className="p-5">
              <h2 className="font-display text-sm font-bold text-ink">Top Target Companies</h2>
              <div className="mt-3 space-y-2">
                {ov.topCompanies.length === 0 ? (
                  <p className="text-xs text-muted">No company-filtered sessions in range.</p>
                ) : (
                  ov.topCompanies.map((row) => (
                    <div key={row.company} className="flex items-center justify-between text-sm">
                      <span className="text-ink">{row.company}</span>
                      <Badge tone="gray">{row.count}</Badge>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by mode"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All modes</option>
          <option value="mock">Mock</option>
          <option value="practice">Practice</option>
          <option value="voice">Voice</option>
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
          <option value="completed">Completed</option>
          <option value="abandoned">Abandoned</option>
        </select>
      </div>

      <DataState
        isLoading={listQuery.isLoading}
        isError={listQuery.isError}
        error={listQuery.error}
        errorTitle="Unable to load interviews"
        onRetry={() => void listQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: MessageSquare,
          title: "No interview sessions found",
          description: "Try clearing mode or status filters.",
          actionLabel: "Reset filters",
          onAction: () => {
            setMode("");
            setStatus("");
            setOffset(0);
          }
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">Started</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Company</th>
                    <th className="px-4 py-3">Difficulty</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-muted/40">
                      <td className="px-5 py-3 text-muted">{formatDate(row.started_at)}</td>
                      <td className="px-4 py-3 capitalize text-ink">{row.mode}</td>
                      <td className="px-4 py-3 text-muted">{row.company_filter || "—"}</td>
                      <td className="px-4 py-3 capitalize text-muted">{row.difficulty_filter || "—"}</td>
                      <td className="px-4 py-3 font-semibold text-ink">
                        {row.overall_score !== null ? row.overall_score : "—"}
                      </td>
                      <td className="px-5 py-3">
                        <Badge
                          tone={
                            row.status === "completed"
                              ? "emerald"
                              : row.status === "active"
                                ? "indigo"
                                : "amber"
                          }
                        >
                          {row.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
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
    </div>
  );
}

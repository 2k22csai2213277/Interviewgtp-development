import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Bot, Cpu, CreditCard, ShieldAlert, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AdminMetricCard, AdminPageHeader, AdminPendingBanner } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Skeleton } from "../../components/ui/Skeleton";
import { adminService } from "../../services/admin";

export default function AdminDashboard() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");

  const overviewQuery = useQuery({
    queryKey: ["admin", "dashboard", "overview", range],
    queryFn: () => adminService.dashboardOverview(range),
    staleTime: 30_000
  });
  const chartsQuery = useQuery({
    queryKey: ["admin", "dashboard", "charts", range],
    queryFn: () => adminService.dashboardCharts(range),
    staleTime: 30_000
  });

  const data = overviewQuery.data;
  const series = chartsQuery.data?.series ?? [];
  const missingMigration = Boolean(data && (!data.ai.available || !data.revenue.available));

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Admin Dashboard"
        description="Verified operational metrics across users, billing, AI providers, interviews, and system health."
        actions={
          <div className="inline-flex rounded-xl border border-border-default bg-surface p-1">
            {(["7d", "30d", "90d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  range === r ? "bg-accent-soft text-accent-text" : "text-muted hover:text-ink"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        }
      />

      {missingMigration ? <AdminPendingBanner migration="021" /> : null}

      <DataState
        isLoading={overviewQuery.isLoading}
        isError={overviewQuery.isError}
        error={overviewQuery.error}
        errorTitle="Unable to load admin dashboard"
        onRetry={() => void overviewQuery.refetch()}
        isEmpty={!data}
        loadingFallback={
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          title: "No dashboard data yet",
          description: "Metrics will appear once staging responds.",
          actionLabel: "Retry",
          onAction: () => void overviewQuery.refetch()
        }}
      >
        {data ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <AdminMetricCard
                label="Total Users"
                value={data.users.total}
                hint={`+${data.users.newRegistrations} in last ${range} · ${data.users.free} Free / ${data.users.pro} Pro`}
                icon={Users}
              />
              <AdminMetricCard
                label="Active Users (MAU)"
                value={data.users.mau}
                hint={`DAU: ${data.users.dau} · WAU: ${data.users.wau}`}
                icon={Activity}
                tone="emerald"
              />
              <AdminMetricCard
                label="Subscriptions"
                value={data.subscriptions.activePaid}
                hint={`Past due: ${data.subscriptions.pastDue} · Suspended: ${data.users.suspended ?? "—"}`}
                icon={CreditCard}
                tone={data.subscriptions.pastDue > 0 ? "amber" : "indigo"}
              />
              <AdminMetricCard
                label="Mock Interviews"
                value={data.interviews.totalMocks}
                hint={`${data.interviews.completedMocks} completed · ${data.interviews.failedEvaluations} failed evals`}
                icon={Bot}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <AdminMetricCard
                label="Estimated MRR"
                value={
                  data.revenue.available
                    ? `₹${(data.revenue.mrrEstimateInr ?? 0).toLocaleString("en-IN")}`
                    : "Pending 021"
                }
                hint={
                  data.revenue.available
                    ? `${data.revenue.paidCount ?? 0} paid · ${data.revenue.failedCount ?? 0} failed`
                    : "Apply migration 021 for ledger"
                }
                icon={CreditCard}
                tone={data.revenue.available ? "emerald" : "amber"}
              />
              <AdminMetricCard
                label="AI Requests"
                value={data.ai.available ? (data.ai.totalRequests ?? 0) : "Pending 021"}
                hint={
                  data.ai.available
                    ? `Groq: ${data.ai.groqRequests ?? 0} \u00b7 Gemini: ${data.ai.geminiRequests ?? 0} · OpenAI: ${data.ai.openaiRequests ?? 0}`
                    : "Apply migration 021 for telemetry"
                }
                icon={Cpu}
              />
              <AdminMetricCard
                label="AI Est. Cost"
                value={
                  data.ai.available ? `$${Number(data.ai.estimatedCostUsd ?? 0).toFixed(4)}` : "Pending 021"
                }
                hint={
                  data.ai.available
                    ? `${(data.ai.totalTokens ?? 0).toLocaleString()} tokens · ${data.ai.failedRequests ?? 0} err`
                    : "Cost tracking activates post-021"
                }
                icon={ShieldAlert}
                tone={data.health.aiEmergencyStop ? "red" : "indigo"}
              />
              <Card className="border-border-default bg-surface shadow-card">
                <CardContent className="space-y-2.5 p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Health Strip</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge
                      tone={
                        data.health.database === "healthy" || data.health.database === "ok"
                          ? "emerald"
                          : "red"
                      }
                    >
                      DB: {data.health.database}
                    </Badge>
                    <Badge
                      tone={
                        data.health.redis === "healthy" || data.health.redis === "ok"
                          ? "emerald"
                          : data.health.redis === "unconfigured" || data.health.redis === "not_configured"
                            ? "gray"
                            : "amber"
                      }
                    >
                      Redis: {data.health.redis}
                    </Badge>
                    <Badge tone={data.health.emailEnabled ? "emerald" : "gray"}>
                      Email: {data.health.emailEnabled ? "ON" : "OFF"}
                    </Badge>
                    <Badge tone={data.health.failedJobs > 0 ? "red" : "emerald"}>
                      Failed jobs: {data.health.failedJobs}
                    </Badge>
                    {data.health.aiEmergencyStop ? <Badge tone="red">AI STOP ON</Badge> : null}
                    {data.health.maintenanceMode ? <Badge tone="amber">MAINTENANCE</Badge> : null}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card className="border-border-default bg-surface shadow-card">
              <CardContent className="p-5">
                <h2 className="font-display text-base font-semibold text-ink">
                  Activity &amp; Registrations ({range})
                </h2>
                {series.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">
                    No activity recorded in this time window.
                  </p>
                ) : (
                  <div className="mt-4 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={series}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="signups" name="New users" fill="#3158EB" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="sessions" name="Sessions" fill="#0D9488" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        ) : null}
      </DataState>
    </div>
  );
}

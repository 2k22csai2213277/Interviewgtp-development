import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ExternalLink, RefreshCw, Server } from "lucide-react";
import toast from "react-hot-toast";
import { AdminMetricCard, AdminPageHeader, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

const serviceTone = (val: unknown): "emerald" | "amber" | "red" | "gray" => {
  const s = typeof val === "string" ? val : JSON.stringify(val);
  if (/\b(unconfigured|not_configured|disabled|false)\b/i.test(s)) return "gray";
  if (/\b(degraded|open|half|half_open)\b/i.test(s)) return "amber";
  if (/\b(ok|healthy|configured|closed|active|enabled)\b/i.test(s)) return "emerald";
  return "red";
};

const SERVICE_LABELS: Record<string, string> = {
  backend: "Backend API",
  database: "Database",
  schema: "Schema",
  redis: "Redis",
  gemini: "Gemini AI",
  geminiCircuit: "Gemini Circuit",
  openai: "OpenAI Fallback",
  stripe: "Stripe",
  email: "Email (Resend)",
  sentry: "Sentry"
};

const formatServiceSummary = (val: unknown): string => {
  if (typeof val === "string") return val;
  if (typeof val === "boolean") return val ? "enabled" : "disabled";
  if (val && typeof val === "object") {
    return Object.entries(val as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(" · ");
  }
  return String(val ?? "unknown");
};

export default function AdminSystemHealth() {
  const queryClient = useQueryClient();
  const [retryTarget, setRetryTarget] = useState<{ id: string; type: string } | null>(null);

  const healthQuery = useQuery({
    queryKey: ["admin", "system", "health"],
    queryFn: () => adminService.systemHealth(),
    staleTime: 10_000
  });

  const jobsQuery = useQuery({
    queryKey: ["admin", "system", "jobs", "failed"],
    queryFn: () => adminService.listJobs("failed"),
    staleTime: 15_000
  });

  const retryMutation = useMutation({
    mutationFn: (v: { id: string; reason: string }) => adminService.retryJob(v.id, v.reason),
    onSuccess: async () => {
      toast.success("Job re-queued for retry and audited.");
      setRetryTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "system"] });
    }
  });

  const health = healthQuery.data;
  const failedJobs = jobsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="System Health"
        description="Live readiness checks, background job queue status, and quick links to Render, Supabase, Stripe, Sentry, and Upstash."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void healthQuery.refetch();
              void jobsQuery.refetch();
            }}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {healthQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : health ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <AdminMetricCard
              label="Environment"
              value={health.environment}
              hint={`Checked: ${formatDate(health.checkedAt)}`}
              icon={Server}
              tone="indigo"
            />
            <AdminMetricCard
              label="Health Latency"
              value={`${health.latencyMs} ms`}
              hint="Probe round-trip"
              icon={Activity}
              tone={health.latencyMs > 1000 ? "amber" : "emerald"}
            />
            <AdminMetricCard
              label="Failed Jobs"
              value={health.jobs.failed ?? 0}
              hint={`Pending: ${health.jobs.pending ?? 0} · Processing: ${health.jobs.processing ?? 0}`}
              icon={RefreshCw}
              tone={(health.jobs.failed ?? 0) > 0 ? "red" : "emerald"}
            />
            <AdminMetricCard
              label="Last Stripe Webhook"
              value={health.lastStripeWebhook?.status ?? "None"}
              hint={
                health.lastStripeWebhook
                  ? `${health.lastStripeWebhook.event_type}`
                  : "No webhook processed yet"
              }
              icon={Activity}
              tone="indigo"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border-default bg-surface shadow-card">
              <CardContent className="p-5">
                <h2 className="font-display text-base font-bold text-ink">Service Dependencies</h2>
                <div className="mt-3 divide-y divide-border-default">
                  {Object.entries(health.services).map(([key, value]) => (
                    <div
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <span className="font-semibold text-ink">{SERVICE_LABELS[key] ?? key}</span>
                      <Badge tone={serviceTone(value)}>{formatServiceSummary(value)}</Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="border-border-default bg-surface shadow-card">
              <CardContent className="p-5">
                <h2 className="font-display text-base font-bold text-ink">External Operations Consoles</h2>
                <p className="mt-1 text-xs text-muted">
                  Reuse authoritative infrastructure dashboards rather than duplicating logs or APM UIs.
                </p>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {Object.entries(health.externalLinks).map(([name, url]) => (
                    <a
                      key={name}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-xl border border-border-default px-3.5 py-2.5 text-sm font-medium text-ink transition hover:bg-surface-muted"
                    >
                      <span className="capitalize">{name}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      <Card className="border-border-default bg-surface shadow-card">
        <CardContent className="p-5">
          <h2 className="font-display text-base font-bold text-ink">Failed Background Jobs</h2>
          {jobsQuery.isLoading ? (
            <Skeleton className="mt-3 h-16 w-full" />
          ) : failedJobs.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No failed jobs in the queue.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-border-default text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="py-2 pr-4">Job Type</th>
                    <th className="py-2 pr-4">Queue</th>
                    <th className="py-2 pr-4">Attempts</th>
                    <th className="py-2 pr-4">Last Error</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {failedJobs.map((job) => (
                    <tr key={job.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-ink">{job.job_type}</td>
                      <td className="py-2.5 pr-4 text-muted">{job.queue}</td>
                      <td className="py-2.5 pr-4 text-muted">
                        {job.attempts}/{job.max_attempts}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-danger">{job.last_error || "—"}</td>
                      <td className="py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRetryTarget({ id: job.id, type: job.job_type })}
                        >
                          Retry
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AdminReasonModal
        open={Boolean(retryTarget)}
        title="Retry failed background job"
        description={`Re-queues job "${retryTarget?.type ?? ""}" (${retryTarget?.id ?? ""}) for worker execution.`}
        confirmLabel="Queue retry"
        loading={retryMutation.isPending}
        onClose={() => setRetryTarget(null)}
        onConfirm={(reason) => {
          if (!retryTarget) return;
          retryMutation.mutate({ id: retryTarget.id, reason });
        }}
      />
    </div>
  );
}

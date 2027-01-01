import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, FileText, Search } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

const PAGE_SIZE = 25;

export default function AdminAuditLogs() {
  const [actionFilter, setActionFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const logsQuery = useQuery({
    queryKey: ["admin", "audit-logs", actionFilter, resourceFilter, offset],
    queryFn: () =>
      adminService.listAuditLogs({
        limit: PAGE_SIZE,
        offset,
        action: actionFilter.trim() || undefined,
        targetResource: resourceFilter.trim() || undefined
      }),
    staleTime: 10_000
  });

  const items = logsQuery.data?.items ?? [];
  const total = logsQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Audit Logs</h1>
        <p className="mt-1 text-sm text-muted">
          Append-only, read-only history of privileged actions with sanitized before/after snapshots.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setOffset(0);
            }}
            placeholder="Filter by action (e.g. admin.grant)"
            className="h-10 w-full rounded-lg border border-border-default bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-subtle"
          />
        </div>
        <input
          type="search"
          value={resourceFilter}
          onChange={(e) => {
            setResourceFilter(e.target.value);
            setOffset(0);
          }}
          placeholder="Filter by resource (e.g. admin_users)"
          className="h-10 min-w-[200px] rounded-lg border border-border-default bg-surface px-3 text-sm text-ink placeholder:text-subtle"
        />
      </div>

      <DataState
        isLoading={logsQuery.isLoading}
        isError={logsQuery.isError}
        error={logsQuery.error}
        errorTitle="Unable to load audit logs"
        onRetry={() => void logsQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: FileText,
          title: "No audit events recorded yet",
          description: "Administrative mutations will appear here automatically.",
          actionLabel: "Reset filters",
          onAction: () => {
            setActionFilter("");
            setResourceFilter("");
            setOffset(0);
          }
        }}
      >
        <div className="space-y-3">
          {items.map((log) => {
            const expanded = expandedId === log.id;
            return (
              <Card key={log.id} className="border-border-default bg-surface shadow-card">
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="indigo">{log.action}</Badge>
                        <span className="text-sm font-semibold text-ink">{log.targetResource}</span>
                        {log.targetId ? (
                          <span className="font-mono text-xs text-subtle">{log.targetId}</span>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted">
                        By <strong>{log.adminEmail ?? log.adminUserId ?? "system"}</strong> ·{" "}
                        {formatDate(log.createdAt)}
                        {log.requestId ? ` · req ${log.requestId}` : ""}
                      </p>
                      {log.reason ? <p className="text-sm text-ink">Reason: {log.reason}</p> : null}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setExpandedId(expanded ? null : log.id)}
                    >
                      {expanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                      {expanded ? "Hide diff" : "View diff"}
                    </Button>
                  </div>

                  {expanded ? (
                    <div className="mt-4 grid gap-3 border-t border-border-default pt-4 md:grid-cols-2">
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-subtle">
                          Previous values
                        </p>
                        <pre className="max-h-56 overflow-auto rounded-lg bg-surface-muted p-3 text-xs text-ink">
                          {JSON.stringify(log.previousValues, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-subtle">
                          New values
                        </p>
                        <pre className="max-h-56 overflow-auto rounded-lg bg-surface-muted p-3 text-xs text-ink">
                          {JSON.stringify(log.newValues, null, 2)}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}

          {total > PAGE_SIZE ? (
            <div className="flex items-center justify-between pt-2 text-sm text-muted">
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
        </div>
      </DataState>
    </div>
  );
}

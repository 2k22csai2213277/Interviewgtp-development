import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, History, Play, Search, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { DataState } from "../components/ui/DataState";
import { Modal } from "../components/ui/Modal";
import { Skeleton } from "../components/ui/Skeleton";
import { ScoreBadge, SessionStatusBadge } from "../components/ui/StatusBadge";
import { sessionsService } from "../services/sessions";
import { formatDate, formatTopic, roundScore } from "../lib/utils";
import type { PracticeSession } from "../types";

const getSessionTopicLabel = (session: PracticeSession): string =>
  formatTopic(
    String(
      session.metadata?.topicLabel ??
        session.company_filter ??
        session.categories?.name ??
        session.metadata?.role ??
        session.metadata?.source ??
        "General"
    )
  );

export default function InterviewHistory() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | "practice" | "mock">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "completed" | "active" | "abandoned">("all");
  const [discardTarget, setDiscardTarget] = useState<PracticeSession | null>(null);

  const historyQuery = useInfiniteQuery({
    queryKey: ["sessions", "history-page"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => sessionsService.history(pageParam, 20),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: 1
  });

  const abandonMutation = useMutation({
    mutationFn: (id: string) => sessionsService.abandon(id),
    onSuccess: async () => {
      setDiscardTarget(null);
      toast.success("Session discarded. Past evaluations were kept.");
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    }
  });

  const allSessions = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.sessions) ?? [],
    [historyQuery.data]
  );
  const totalCount = historyQuery.data?.pages[0]?.total ?? allSessions.length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSessions.filter((session) => {
      if (modeFilter !== "all" && session.mode !== modeFilter) return false;
      if (statusFilter !== "all" && session.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        getSessionTopicLabel(session),
        session.mode,
        session.company_filter ?? "",
        String(session.metadata?.role ?? "")
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allSessions, modeFilter, search, statusFilter]);

  const completedCount = allSessions.filter((s) => s.status === "completed").length;
  const activeCount = allSessions.filter((s) => s.status === "active").length;
  const scored = allSessions.filter(
    (s) => typeof s.overall_score === "number" && Number.isFinite(s.overall_score)
  );
  const avgScore = scored.length
    ? scored.reduce((sum, s) => sum + Number(s.overall_score), 0) / scored.length
    : null;

  const resumeRoute = (session: PracticeSession) =>
    session.mode === "mock" ? `/mock?session=${session.id}` : `/session/${session.id}`;

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Interview History"
        description="Review past practice rounds, resume unfinished sessions, and open hiring scorecards."
        actions={
          <Button type="button" variant="primary" onClick={() => navigate("/mock")}>
            <Play className="h-4 w-4" aria-hidden="true" />
            New mock interview
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Total sessions", value: totalCount },
          { label: "Completed", value: completedCount },
          { label: "Active", value: activeCount },
          { label: "Average score", value: avgScore !== null ? `${roundScore(avgScore)}%` : "—" }
        ].map((item) => (
          <div key={item.label} className="summit-card min-w-0 p-4">
            <p className="text-xs font-medium text-muted">{item.label}</p>
            {historyQuery.isLoading ? (
              <Skeleton className="mt-2 h-7 w-16" />
            ) : (
              <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-ink">{item.value}</p>
            )}
          </div>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search sessions"
                placeholder="Search by topic, role, or company..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-10 w-full rounded-[10px] border border-border-default bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-subtle outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by mode"
                value={modeFilter}
                onChange={(event) => setModeFilter(event.target.value as typeof modeFilter)}
                className="h-10 rounded-[10px] border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="all">All modes</option>
                <option value="practice">Practice</option>
                <option value="mock">Mock Room</option>
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
                className="h-10 rounded-[10px] border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="all">All statuses</option>
                <option value="completed">Completed</option>
                <option value="active">Active</option>
                <option value="abandoned">Abandoned</option>
              </select>
            </div>
          </div>

          <DataState
            isLoading={historyQuery.isLoading}
            isError={historyQuery.isError}
            error={historyQuery.error}
            errorTitle="Unable to load interview history"
            onRetry={() => void historyQuery.refetch()}
            isEmpty={!filtered.length}
            emptyProps={{
              icon: allSessions.length ? History : CalendarCheck,
              title: allSessions.length ? "No matching sessions" : "No sessions yet",
              description: allSessions.length
                ? "Try clearing your search or changing the filters above."
                : "Complete a practice round or mock interview to build your history.",
              actionLabel: allSessions.length ? "Reset filters" : "Start a mock interview",
              onAction: () => {
                if (allSessions.length) {
                  setSearch("");
                  setModeFilter("all");
                  setStatusFilter("all");
                } else {
                  void navigate("/mock");
                }
              }
            }}
            loadingFallback={
              <div className="space-y-3" aria-busy="true" aria-label="Loading interview history">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-12 w-full" />
                ))}
              </div>
            }
          >
            {/* Mobile stacked cards */}
            <div className="divide-y divide-border-default sm:hidden">
              {filtered.map((session) => (
                <div key={session.id} className="space-y-2.5 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{getSessionTopicLabel(session)}</p>
                      <p className="text-xs text-subtle">
                        <span className="capitalize">{session.mode}</span> · {formatDate(session.started_at)}
                      </p>
                    </div>
                    <SessionStatusBadge status={session.status} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ScoreBadge score={session.overall_score} />
                    <div className="flex items-center gap-2">
                      {session.status === "active" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setDiscardTarget(session)}
                        >
                          <Trash2 className="h-4 w-4 text-subtle" aria-hidden="true" />
                          Discard
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant={session.status === "active" ? "primary" : "outline"}
                        onClick={() =>
                          navigate(
                            session.status === "active"
                              ? resumeRoute(session)
                              : `/sessions/${session.id}/results`
                          )
                        }
                      >
                        {session.status === "active" ? "Resume" : "View"}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-default text-xs font-medium text-subtle">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">Date</th>
                    <th className="py-2.5 pr-3 font-medium">Topic / Role</th>
                    <th className="py-2.5 pr-3 font-medium">Mode</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 pr-3 font-medium">Score</th>
                    <th className="py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {filtered.map((session) => (
                    <tr key={session.id} className="hover:bg-surface-muted/40">
                      <td className="whitespace-nowrap py-3 pr-3 text-muted">
                        {formatDate(session.started_at)}
                      </td>
                      <td className="py-3 pr-3 font-medium text-ink">{getSessionTopicLabel(session)}</td>
                      <td className="py-3 pr-3 capitalize text-muted">{session.mode}</td>
                      <td className="py-3 pr-3">
                        <SessionStatusBadge status={session.status} />
                      </td>
                      <td className="py-3 pr-3">
                        <ScoreBadge score={session.overall_score} />
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {session.status === "active" ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Discard ${getSessionTopicLabel(session)} session`}
                              onClick={() => setDiscardTarget(session)}
                            >
                              <Trash2 className="h-4 w-4 text-subtle" aria-hidden="true" />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant={session.status === "active" ? "primary" : "outline"}
                            onClick={() =>
                              navigate(
                                session.status === "active"
                                  ? resumeRoute(session)
                                  : `/sessions/${session.id}/results`
                              )
                            }
                          >
                            {session.status === "active" ? "Resume" : "View scorecard"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataState>

          {historyQuery.hasNextPage ? (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                loading={historyQuery.isFetchingNextPage}
                onClick={() => void historyQuery.fetchNextPage()}
              >
                Load more sessions
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(discardTarget)}
        onClose={() => setDiscardTarget(null)}
        title="Discard this session?"
      >
        <div className="space-y-4">
          <p className="text-sm leading-6 text-muted">
            This marks your unfinished{" "}
            <span className="font-medium text-ink">
              {discardTarget ? getSessionTopicLabel(discardTarget) : ""}
            </span>{" "}
            session as abandoned. Existing evaluations are kept.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDiscardTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={abandonMutation.isPending}
              onClick={() => {
                if (discardTarget) abandonMutation.mutate(discardTarget.id);
              }}
            >
              Discard session
            </Button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  );
}

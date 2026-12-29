import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Card, CardContent } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { Skeleton } from "../components/ui/Skeleton";
import { analyticsService } from "../services/analytics";

export default function Leaderboard() {
  const query = useQuery({
    queryKey: ["analytics", "leaderboard"],
    queryFn: analyticsService.leaderboard
  });

  const entries = query.data ?? [];

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="max-w-4xl space-y-5">
        <PageHeader
          title="Weekly Leaderboard"
          description="Ranked by completed session points over the last 7 days. Names appear only when members opt in with a public display name; everyone else is shown as Anonymous candidate."
          actions={
            <Link
              to="/settings"
              className="text-sm font-medium text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
            >
              Leaderboard privacy
            </Link>
          }
        />

        <Card className="border-border-default bg-surface">
          <CardContent>
            {query.isLoading ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton key={index} className="h-16 w-full" />
                ))}
              </div>
            ) : query.isError ? (
              <QueryErrorBanner
                title="Unable to load weekly leaderboard"
                error={query.error}
                onRetry={() => void query.refetch()}
              />
            ) : entries.length ? (
              <ul className="space-y-2.5" aria-label="Leaderboard rankings">
                {entries.map((entry, index) => {
                  const safeName =
                    entry.name && !entry.name.includes("@") ? entry.name : "Anonymous candidate";
                  return (
                    <li
                      key={entry.userId}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 sm:p-4 ${
                        entry.isCurrentUser
                          ? "border-blue-600/40 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-950/40"
                          : "border-border-default bg-surface-muted/40"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-bold ${
                            index === 0
                              ? "bg-blue-600 text-white"
                              : "border border-border-default bg-surface text-ink"
                          }`}
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {safeName} {entry.isCurrentUser ? "(You)" : ""}
                          </p>
                          <p className="text-xs text-muted">
                            {entry.sessions} {entry.sessions === 1 ? "session" : "sessions"} · Avg{" "}
                            {entry.avgScore}%
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-sm font-bold text-ink">
                        <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
                        {entry.totalPoints} pts
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={Trophy}
                title="No weekly rankings yet"
                description="Complete a practice or mock interview session to appear on this week's leaderboard."
                actionLabel="Start practice"
                actionTo="/questions"
              />
            )}
          </CardContent>
        </Card>
      </PageContainer>
    </PageWrapper>
  );
}

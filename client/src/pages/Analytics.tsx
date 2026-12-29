import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart3, CheckCircle2, Flame, Target, Trophy } from "lucide-react";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Card, CardContent, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { Skeleton } from "../components/ui/Skeleton";
import { LazyScoreLineChart, LazyTopicBarChart } from "../components/analytics/LazyCharts";
import { StreakCalendar } from "../components/analytics/StreakCalendar";
import { analyticsService } from "../services/analytics";
import { useSession } from "../hooks/useSession";
import { formatDate, formatTopic, roundScore } from "../lib/utils";

export default function Analytics() {
  const navigate = useNavigate();
  const { createSession } = useSession();
  const [range, setRange] = useState<"7d" | "30d" | "all">("30d");

  const summaryQuery = useQuery({
    queryKey: ["analytics", "summary", {}],
    queryFn: analyticsService.summary,
    staleTime: 30_000
  });
  const scoresQuery = useQuery({
    queryKey: ["analytics", "scores", { range }],
    queryFn: () => analyticsService.scores(range),
    staleTime: 30_000
  });
  const skillsQuery = useQuery({
    queryKey: ["analytics", "skills", {}],
    queryFn: analyticsService.skills,
    staleTime: 30_000
  });
  const weakQuery = useQuery({
    queryKey: ["analytics", "weak-areas", {}],
    queryFn: analyticsService.weakAreas,
    staleTime: 30_000
  });
  const activityQuery = useQuery({
    queryKey: ["analytics", "activity", {}],
    queryFn: analyticsService.activity,
    staleTime: 30_000
  });

  const summary = summaryQuery.data ?? {
    totalSessions: 0,
    avgScore: 0,
    evaluatedAnswersCount: 0,
    streak: 0,
    bestTopic: "No topics yet",
    questionsAnsweredThisWeek: 0
  };

  const evaluatedCount = summary.evaluatedAnswersCount ?? 0;

  const skillBarData = (skillsQuery.data ?? []).slice(0, 8).map((skill) => ({
    topic: skill.topic,
    mastery: Number(skill.mastery_score ?? 0),
    attempts: skill.attempts
  }));

  const metrics = [
    { label: "Completed sessions", value: String(summary.totalSessions), hint: undefined, icon: BarChart3 },
    {
      label: "Average answer score",
      value: evaluatedCount > 0 ? `${roundScore(summary.avgScore)}%` : "—",
      hint:
        evaluatedCount > 0
          ? `${evaluatedCount} ${evaluatedCount === 1 ? "answer" : "answers"}`
          : "No scored answers yet",
      icon: Target
    },
    { label: "Current streak", value: `${summary.streak}d`, hint: undefined, icon: Flame },
    {
      label: "Strongest topic",
      value:
        summary.bestTopic && summary.bestTopic !== "No topics yet"
          ? formatTopic(summary.bestTopic)
          : "None yet",
      hint: undefined,
      icon: Trophy
    }
  ];

  const lineData =
    scoresQuery.data?.map((item) => ({
      date: new Date(item.completed_at).toLocaleDateString("en-GB", { month: "short", day: "numeric" }),
      score: Number(item.overall_score),
      mode: item.mode
    })) ?? [];

  const practiceWeakTopic = (topic: string) => {
    createSession.mutate(
      { mode: "practice", questionCount: 5, difficultyFilter: "medium", topicFilter: topic },
      { onSuccess: ({ session }) => navigate(`/session/${session.id}`) }
    );
  };

  const weakList = weakQuery.data ?? [];

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="space-y-5">
        <PageHeader
          title="Analytics"
          description="Your evaluation averages, session score trend, and topic mastery."
        />

        {summaryQuery.isError ? (
          <QueryErrorBanner
            title="Unable to load analytics summary"
            error={summaryQuery.error}
            onRetry={() => void summaryQuery.refetch()}
          />
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <Card key={metric.label} className="border-border-default bg-surface">
                <CardContent className="flex items-start justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted">{metric.label}</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="mt-2 h-7 w-16" />
                    ) : (
                      <>
                        <p className="mt-1.5 truncate font-display text-xl font-bold text-ink sm:text-2xl">
                          {metric.value}
                        </p>
                        {metric.hint ? <p className="mt-0.5 text-xs text-muted">{metric.hint}</p> : null}
                      </>
                    )}
                  </div>
                  <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-muted text-muted sm:flex">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="border-border-default bg-surface">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">Session score over time</h2>
            <div className="flex rounded-lg bg-surface-muted p-1">
              {(["7d", "30d", "all"] as const).map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => setRange(item)}
                  className={`min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    range === item ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
                  }`}
                >
                  {item === "all" ? "All" : item}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {scoresQuery.isLoading ? (
              <Skeleton className="h-64 w-full sm:h-72" />
            ) : scoresQuery.isError ? (
              <QueryErrorBanner
                title="Unable to load score trend"
                error={scoresQuery.error}
                onRetry={() => void scoresQuery.refetch()}
              />
            ) : (
              <LazyScoreLineChart data={lineData} />
            )}
          </CardContent>
        </Card>

        <Card className="border-border-default bg-surface">
          <CardHeader>
            <h2 className="text-base font-semibold text-ink">Topic mastery</h2>
          </CardHeader>
          <CardContent>
            {skillsQuery.isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : skillsQuery.isError ? (
              <QueryErrorBanner
                title="Unable to load topic mastery"
                error={skillsQuery.error}
                onRetry={() => void skillsQuery.refetch()}
              />
            ) : (
              <LazyTopicBarChart data={skillBarData} />
            )}
          </CardContent>
        </Card>

        <Card className="border-border-default bg-surface">
          <CardHeader>
            <h2 className="text-base font-semibold text-ink">Practice activity</h2>
          </CardHeader>
          <CardContent>
            {activityQuery.isLoading ? (
              <Skeleton className="h-28 w-full" />
            ) : activityQuery.isError ? (
              <QueryErrorBanner
                title="Unable to load practice activity"
                error={activityQuery.error}
                onRetry={() => void activityQuery.refetch()}
              />
            ) : (
              <StreakCalendar activity={activityQuery.data} />
            )}
          </CardContent>
        </Card>

        <Card className="border-border-default bg-surface">
          <CardHeader>
            <h2 className="text-base font-semibold text-ink">Topics to review</h2>
          </CardHeader>
          <CardContent>
            {weakQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : weakQuery.isError ? (
              <QueryErrorBanner
                title="Unable to load review topics"
                error={weakQuery.error}
                onRetry={() => void weakQuery.refetch()}
              />
            ) : !weakList.length ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="No topics due for review"
                description="Finish a practice session to track your strongest and weakest areas."
                actionLabel="Browse questions"
                actionTo="/questions"
              />
            ) : (
              <>
                {/* Mobile stacked list */}
                <ul className="divide-y divide-border-default md:hidden">
                  {weakList.map((skill) => (
                    <li key={skill.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{formatTopic(skill.topic)}</span>
                        <span className="font-mono text-sm font-semibold text-ink">
                          {roundScore(skill.mastery_score)}%
                        </span>
                      </div>
                      <p className="text-xs text-muted">
                        {skill.attempts} {skill.attempts === 1 ? "attempt" : "attempts"} · Next review{" "}
                        {formatDate(skill.next_review_at)}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-[40px] w-full"
                        loading={createSession.isPending}
                        onClick={() => practiceWeakTopic(skill.topic)}
                      >
                        Practice now
                      </Button>
                    </li>
                  ))}
                </ul>

                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border-default text-xs font-medium text-muted">
                      <tr>
                        <th className="py-2 pr-4">Topic</th>
                        <th className="px-4 py-2">Mastery</th>
                        <th className="px-4 py-2">Attempts</th>
                        <th className="px-4 py-2">Next review</th>
                        <th className="py-2 pl-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {weakList.map((skill) => (
                        <tr key={skill.id}>
                          <td className="py-3 pr-4 font-semibold text-ink">{formatTopic(skill.topic)}</td>
                          <td className="px-4 py-3 font-mono text-ink">{roundScore(skill.mastery_score)}%</td>
                          <td className="px-4 py-3 text-muted">{skill.attempts}</td>
                          <td className="px-4 py-3 text-muted">{formatDate(skill.next_review_at)}</td>
                          <td className="py-3 pl-4 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              loading={createSession.isPending}
                              onClick={() => practiceWeakTopic(skill.topic)}
                            >
                              Practice now
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </PageContainer>
    </PageWrapper>
  );
}

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Play, Target, Trophy } from "lucide-react";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { ActiveSessionPrompt } from "../components/session/ActiveSessionPrompt";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { DataState } from "../components/ui/DataState";
import { Skeleton } from "../components/ui/Skeleton";
import { useStartPractice } from "../hooks/useStartPractice";
import { analyticsService } from "../services/analytics";
import { formatDate, formatTopic, roundScore } from "../lib/utils";

type FilterMode = "all" | "due" | "focus" | "strong";
type SortMode = "lowest" | "highest" | "attempts" | "name";

export default function SkillAssessment() {
  const starter = useStartPractice();
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sort, setSort] = useState<SortMode>("lowest");

  const skillsQuery = useQuery({
    queryKey: ["analytics", "skills", {}],
    queryFn: analyticsService.skills,
    staleTime: 30_000,
    retry: 1
  });
  const dueQuery = useQuery({
    queryKey: ["analytics", "due-reviews", {}],
    queryFn: analyticsService.dueReviews,
    staleTime: 60_000,
    retry: 1
  });

  const skills = skillsQuery.data ?? [];
  const dueSet = useMemo(
    () => new Set((dueQuery.data?.dueSkills ?? []).map((s) => s.topic)),
    [dueQuery.data?.dueSkills]
  );

  const avgMastery = skills.length
    ? skills.reduce((sum, s) => sum + Number(s.mastery_score ?? 0), 0) / skills.length
    : null;
  const focusCount = skills.filter((s) => Number(s.mastery_score ?? 0) < 60).length;
  const dueCount = skills.filter((s) => dueSet.has(s.topic)).length;

  const visibleSkills = useMemo(() => {
    const list = skills.filter((skill) => {
      const score = Number(skill.mastery_score ?? 0);
      if (filter === "due") return dueSet.has(skill.topic);
      if (filter === "focus") return score < 60;
      if (filter === "strong") return score >= 80;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === "lowest") return Number(a.mastery_score) - Number(b.mastery_score);
      if (sort === "highest") return Number(b.mastery_score) - Number(a.mastery_score);
      if (sort === "attempts") return Number(b.attempts) - Number(a.attempts);
      return formatTopic(a.topic).localeCompare(formatTopic(b.topic));
    });
  }, [dueSet, filter, skills, sort]);

  const practiceTopic = (topic?: string) => {
    void starter.requestStart({
      mode: "practice",
      questionCount: 5,
      difficultyFilter: "medium",
      topicFilter: topic ?? "system-design"
    });
  };

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Skill Assessment"
        description="Track real mastery scores by topic, spot areas needing focus, and launch targeted drills."
        actions={
          <Button
            type="button"
            variant="primary"
            loading={starter.isBusy}
            onClick={() => practiceTopic(visibleSkills[0]?.topic)}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Practice weakest topic
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Topics tracked", value: skills.length, icon: Target },
          {
            label: "Average mastery",
            value: avgMastery !== null ? `${roundScore(avgMastery)}%` : "—",
            icon: Trophy
          },
          { label: "Due for review", value: dueCount, icon: Clock },
          { label: "Needs focus (<60%)", value: focusCount, icon: AlertCircle }
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <div key={metric.label} className="summit-card summit-metric-card min-w-0 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted">{metric.label}</p>
                <span className="summit-metric-icon">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              {skillsQuery.isLoading ? (
                <Skeleton className="mt-2 h-7 w-16" />
              ) : (
                <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-ink">{metric.value}</p>
              )}
            </div>
          );
        })}
      </div>

      <Card>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All topics"],
                  ["due", "Due for review"],
                  ["focus", "Needs focus"],
                  ["strong", "Strong (80%+)"]
                ] as Array<[FilterMode, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`min-h-[36px] rounded-[10px] border px-3 text-xs font-semibold transition-colors ${
                    filter === key
                      ? "border-blue-600 bg-accent-soft text-accent-text"
                      : "border-border-default bg-surface text-muted hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="Sort skills"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortMode)}
              className="h-9 rounded-[10px] border border-border-default bg-surface px-3 text-xs font-medium text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="lowest">Sort: Lowest mastery</option>
              <option value="highest">Sort: Highest mastery</option>
              <option value="attempts">Sort: Most attempts</option>
              <option value="name">Sort: Topic A–Z</option>
            </select>
          </div>

          <DataState
            isLoading={skillsQuery.isLoading}
            isError={skillsQuery.isError}
            error={skillsQuery.error}
            errorTitle="Unable to load skill assessment"
            onRetry={() => void skillsQuery.refetch()}
            isEmpty={!visibleSkills.length}
            emptyProps={{
              icon: skills.length ? CheckCircle2 : Target,
              title: skills.length ? "No topics match this filter" : "No skill assessments yet",
              description: skills.length
                ? "Switch back to All topics to see your full mastery breakdown."
                : "Complete at least one evaluated practice question to start measuring topic mastery.",
              actionLabel: skills.length ? "Show all topics" : "Start practice",
              onAction: () => {
                if (skills.length) setFilter("all");
                else practiceTopic();
              }
            }}
            loadingFallback={
              <div className="space-y-3" aria-busy="true" aria-label="Loading skill assessment">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-16 w-full" />
                ))}
              </div>
            }
          >
            <div className="grid gap-3 md:grid-cols-2">
              {visibleSkills.map((skill) => {
                const mastery = Math.max(0, Math.min(100, Number(skill.mastery_score ?? 0)));
                const isDue = dueSet.has(skill.topic);
                const label = formatTopic(skill.topic);
                const statusBadge = isDue ? (
                  <Badge tone="amber">Due for review</Badge>
                ) : mastery >= 80 ? (
                  <Badge tone="emerald">Strong</Badge>
                ) : mastery < 60 ? (
                  <Badge tone="red">Needs focus</Badge>
                ) : (
                  <Badge tone="indigo">Developing</Badge>
                );

                return (
                  <div
                    key={skill.id}
                    className="summit-card summit-card-hover flex flex-col justify-between gap-3 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-semibold text-ink">{label}</h2>
                        <p className="mt-0.5 text-xs text-subtle">
                          {skill.attempts} {skill.attempts === 1 ? "attempt" : "attempts"} · Next review{" "}
                          {formatDate(skill.next_review_at)}
                        </p>
                      </div>
                      {statusBadge}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted">Mastery score</span>
                        <span className="font-mono font-semibold text-ink">{roundScore(mastery)}%</span>
                      </div>
                      <div className="summit-progress-track h-2.5 w-full">
                        <div
                          className={`summit-progress-bar h-full ${
                            mastery >= 80 ? "bg-emerald-500" : mastery >= 60 ? "bg-blue-600" : "bg-amber-500"
                          }`}
                          style={{ width: `${Math.max(4, mastery)}%` }}
                        />
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full"
                      loading={starter.isBusy}
                      onClick={() => practiceTopic(skill.topic)}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Practice {label}
                    </Button>
                  </div>
                );
              })}
            </div>
          </DataState>
        </CardContent>
      </Card>

      <ActiveSessionPrompt
        session={starter.pendingSession}
        startingFresh={starter.isBusy}
        onClose={starter.dismissPrompt}
        onResume={starter.resumeMatch}
        onStartFresh={starter.startFreshFromPrompt}
      />
    </PageContainer>
  );
}

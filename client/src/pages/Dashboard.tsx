import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  FileText,
  Flame,
  LineChart,
  Play,
  Target,
  Trash2,
  Trophy,
  Upload
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { ActiveSessionPrompt } from "../components/session/ActiveSessionPrompt";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader } from "../components/ui/Card";
import { DataState } from "../components/ui/DataState";
import { Modal } from "../components/ui/Modal";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { Skeleton } from "../components/ui/Skeleton";
import { ScoreBadge, SessionStatusBadge } from "../components/ui/StatusBadge";
import { VoiceMark } from "../components/ui/VoiceMark";
import { SkillHeatmap } from "../components/analytics/SkillHeatmap";
import { useAuth } from "../hooks/useAuth";
import { useStartPractice } from "../hooks/useStartPractice";
import { analyticsService } from "../services/analytics";
import { sessionsService } from "../services/sessions";
import { questionsService } from "../services/questions";
import { resumesService } from "../services/resumes";
import { formatDate, formatTopic, roundScore } from "../lib/utils";
import type { PracticeSession } from "../types";

const fallbackSummary = {
  streak: 0,
  totalSessions: 0,
  avgScore: 0,
  evaluatedAnswersCount: 0,
  bestTopic: "No topics yet",
  questionsAnsweredThisWeek: 0
};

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

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const starter = useStartPractice();
  const [practiceSource, setPracticeSource] = useState<"topic" | "resume">("topic");
  const [selectedTopic, setSelectedTopic] = useState("python");
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [resumeAiConsent, setResumeAiConsent] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<PracticeSession | null>(null);

  const summaryQuery = useQuery({
    queryKey: ["analytics", "summary", {}],
    queryFn: analyticsService.summary,
    staleTime: 30_000,
    retry: 1
  });
  const skillsQuery = useQuery({
    queryKey: ["analytics", "skills", {}],
    queryFn: analyticsService.skills,
    staleTime: 30_000,
    retry: 1
  });
  const dueReviewsQuery = useQuery({
    queryKey: ["analytics", "due-reviews", {}],
    queryFn: analyticsService.dueReviews,
    staleTime: 60_000,
    retry: 1
  });
  const sessionsQuery = useQuery({
    queryKey: ["sessions", "history", { cursor: 0, limit: 10 }],
    queryFn: () => sessionsService.history(0, 10),
    staleTime: 30_000,
    retry: 1
  });
  const topicsQuery = useQuery({
    queryKey: ["questions", "topics", {}],
    queryFn: questionsService.topics,
    staleTime: 5 * 60_000,
    retry: 1
  });
  const resumesQuery = useQuery({
    queryKey: ["resumes", "list", {}],
    queryFn: resumesService.list,
    staleTime: 60_000,
    retry: 1
  });

  const uploadResume = useMutation({
    mutationFn: (file: File) => resumesService.upload(file, resumeAiConsent),
    onSuccess: async (resume) => {
      setSelectedResumeId(resume.id);
      setPracticeSource("resume");
      await queryClient.invalidateQueries({ queryKey: ["resumes", "list", {}] });
    }
  });
  const deleteResume = useMutation({
    mutationFn: (id: string) => resumesService.remove(id),
    onSuccess: async () => {
      setSelectedResumeId("");
      await queryClient.invalidateQueries({ queryKey: ["resumes", "list", {}] });
    }
  });
  const abandonMutation = useMutation({
    mutationFn: (id: string) => sessionsService.abandon(id),
    onSuccess: async () => {
      setDiscardTarget(null);
      toast.success("Session discarded. Past evaluations were kept.");
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    }
  });

  const summary = summaryQuery.data ?? fallbackSummary;
  const sessions = sessionsQuery.data?.sessions ?? [];
  const activeSessions = sessions.filter((session) => session.status === "active");
  const latestActive = activeSessions[0] ?? null;

  const startPractice = (topicOverride?: string) => {
    void starter.requestStart({
      mode: "practice",
      questionCount: 5,
      difficultyFilter: "medium",
      topicFilter: practiceSource === "topic" || topicOverride ? (topicOverride ?? selectedTopic) : undefined,
      resumeId: !topicOverride && practiceSource === "resume" ? selectedResumeId || undefined : undefined
    });
  };

  const hasAnswerCount = typeof summary.evaluatedAnswersCount === "number";
  const answerCount = summary.evaluatedAnswersCount ?? 0;
  const avgScoreDisplay = hasAnswerCount
    ? answerCount > 0
      ? `${roundScore(summary.avgScore)}%`
      : "—"
    : `${roundScore(summary.avgScore)}%`;
  const avgScoreCaption = hasAnswerCount
    ? answerCount === 0
      ? "No graded answers yet"
      : `From ${answerCount} graded answer${answerCount === 1 ? "" : "s"}`
    : "Across graded answers";

  const metrics = [
    {
      label: "Completed sessions",
      value: summary.totalSessions,
      caption: "Finished rounds",
      icon: CalendarCheck
    },
    {
      label: "Average answer score",
      value: avgScoreDisplay,
      caption: avgScoreCaption,
      icon: LineChart
    },
    {
      label: "Strongest topic",
      value:
        summary.bestTopic && summary.bestTopic !== "No topics yet"
          ? formatTopic(summary.bestTopic)
          : "None yet",
      caption: "Highest mastery score",
      icon: Trophy
    },
    {
      label: "Answers this week",
      value: summary.questionsAnsweredThisWeek,
      caption: "Last 7 days",
      icon: Target
    }
  ];

  const resumeSessionRoute = (session: PracticeSession) =>
    session.mode === "mock" ? "/mock" : `/session/${session.id}`;

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title={`Welcome back${profile?.full_name ? `, ${profile.full_name}` : ""}`}
        description="Pick up where you left off or start a focused practice round."
        actions={
          <Badge tone="amber" className="px-3 py-1 text-sm">
            <Flame className="h-4 w-4" aria-hidden="true" />
            {summary.streak} day streak
          </Badge>
        }
      />

      {/* Active session continuation banner when present */}
      {latestActive ? (
        <Card className="border-blue-200 bg-blue-50/70 dark:border-blue-900/70 dark:bg-blue-950/50">
          <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <SessionStatusBadge status={latestActive.status} />
                {activeSessions.length > 1 ? (
                  <span className="text-xs text-muted">{activeSessions.length} unfinished sessions</span>
                ) : null}
              </div>
              <h2 className="font-display text-lg font-bold text-ink">
                Continue {getSessionTopicLabel(latestActive)}
              </h2>
              <p className="text-sm text-muted">
                <span className="capitalize">{latestActive.mode}</span> · Started{" "}
                {formatDate(latestActive.started_at)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <Button type="button" variant="outline" onClick={() => setDiscardTarget(latestActive)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Discard
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => navigate(resumeSessionRoute(latestActive))}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Resume session
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Row 1: Two-column next action FIRST, above metrics */}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader className="py-3.5">
            <h2 className="text-base font-semibold text-ink">Start focused practice</h2>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1 text-sm font-medium">
              <button
                type="button"
                className={`min-h-[36px] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  practiceSource === "topic" ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
                onClick={() => setPracticeSource("topic")}
              >
                Topic
              </button>
              <button
                type="button"
                className={`min-h-[36px] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  practiceSource === "resume" ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
                onClick={() => setPracticeSource("resume")}
              >
                Resume
              </button>
            </div>

            {practiceSource === "topic" ? (
              <div className="flex flex-col gap-3 sm:flex-row">
                <select
                  aria-label="Practice topic"
                  className="h-10 min-w-0 flex-1 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  value={selectedTopic}
                  onChange={(event) => setSelectedTopic(event.target.value)}
                >
                  {(
                    topicsQuery.data ?? [
                      { label: "Python", value: "python" },
                      { label: "Java", value: "java" },
                      { label: "System Design", value: "system-design" },
                      { label: "Ruby", value: "ruby" },
                      { label: "Go / Golang", value: "go" }
                    ]
                  ).map((topic) => (
                    <option key={topic.value} value={topic.value}>
                      {topic.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant={latestActive ? "outline" : "primary"}
                  className="sm:shrink-0"
                  onClick={() => startPractice()}
                  loading={starter.isBusy}
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Start practice
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Uploaded resumes"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                    value={selectedResumeId}
                    onChange={(event) => setSelectedResumeId(event.target.value)}
                  >
                    <option value="">Select uploaded resume</option>
                    {(resumesQuery.data ?? []).map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.file_name}
                      </option>
                    ))}
                  </select>
                  {selectedResumeId ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Delete selected resume"
                      loading={deleteResume.isPending}
                      onClick={() => deleteResume.mutate(selectedResumeId)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete
                    </Button>
                  ) : null}
                </div>
                <label className="flex items-start gap-2.5 rounded-lg border border-border-default bg-surface-muted/50 p-2.5 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={resumeAiConsent}
                    onChange={(event) => setResumeAiConsent(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border-strong text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    I consent to sending extracted text from my resume to third-party AI providers (Gemini /
                    OpenAI) for tailored interview questions and evaluation.
                  </span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <label
                    className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-dashed px-3 text-sm font-medium ${
                      resumeAiConsent
                        ? "cursor-pointer border-border-strong bg-surface-muted/50 text-ink hover:border-blue-500 hover:text-accent-text"
                        : "cursor-not-allowed border-border-default bg-surface-muted text-subtle"
                    }`}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Upload PDF
                    <input
                      className="hidden"
                      type="file"
                      accept="application/pdf"
                      disabled={!resumeAiConsent}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file && resumeAiConsent) uploadResume.mutate(file);
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant={latestActive ? "outline" : "primary"}
                    onClick={() => startPractice()}
                    loading={starter.isBusy || uploadResume.isPending}
                    disabled={!selectedResumeId}
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    Start practice
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Signature Summit Mock Room Banner Card */}
        <section className="summit-mock-banner flex min-w-0 items-center justify-between gap-4 p-5 shadow-card">
          <img
            src="/summit.webp"
            alt=""
            className="summit-mock-banner-bg"
            loading="lazy"
            aria-hidden="true"
          />
          <div className="summit-mock-banner-scrim" aria-hidden="true" />
          <div className="relative z-10 min-w-0 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-text">
              Zara · AI Interviewer
            </span>
            <h2 className="font-display text-lg font-semibold text-ink">Mock Room</h2>
            <p className="max-w-xs text-xs leading-5 text-muted">
              Run a timed 4-stage interview loop with realistic pushback and a hiring scorecard.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-white/90 dark:bg-slate-900/90"
              onClick={() => navigate("/mock")}
            >
              Set up an interview
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
          <div className="relative z-10 hidden shrink-0 sm:block">
            <VoiceMark size={72} state="idle" showWaves={false} />
          </div>
        </section>
      </div>

      {/* Row 2: Key metrics with tinted icon squares */}
      {summaryQuery.isError ? (
        <QueryErrorBanner
          title="Unable to load summary metrics"
          error={summaryQuery.error}
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div key={metric.label} className="summit-card min-w-0 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-muted">{metric.label}</p>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                {summaryQuery.isLoading ? (
                  <Skeleton className="mt-3 h-7 w-20" />
                ) : (
                  <p className="mt-2 font-display text-2xl font-bold text-ink">{metric.value}</p>
                )}
                <p className="mt-0.5 text-xs text-subtle">{metric.caption}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Row 3: Plain-language review nudge */}
      {(dueReviewsQuery.data?.dueSkills?.length ?? 0) > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Topics due for review</p>
            <p className="mt-0.5 text-sm text-amber-800 dark:text-amber-300">
              {dueReviewsQuery
                .data!.dueSkills.slice(0, 3)
                .map((s) => `${formatTopic(s.topic)} (${roundScore(s.mastery_score)}%)`)
                .join(", ")}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => startPractice(dueReviewsQuery.data!.dueSkills[0].topic)}
            loading={starter.isBusy}
          >
            Practice {formatTopic(dueReviewsQuery.data!.dueSkills[0].topic)}
          </Button>
        </div>
      ) : null}

      {/* Row 4: Skill mastery & Recent sessions with strict loading/error/empty states */}
      <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-ink">Skill mastery</h2>
          </CardHeader>
          <CardContent>
            <DataState
              isLoading={skillsQuery.isLoading}
              isError={skillsQuery.isError}
              error={skillsQuery.error}
              errorTitle="Unable to load skill mastery"
              onRetry={() => void skillsQuery.refetch()}
              isEmpty={!(skillsQuery.data ?? []).length}
              emptyProps={{
                icon: Trophy,
                title: "No topic scores yet",
                description: "Answer a practice question to start tracking topic mastery.",
                actionLabel: "Start practice",
                onAction: () => startPractice(),
                compact: true
              }}
              loadingFallback={
                <div className="space-y-3" aria-busy="true" aria-label="Loading skill mastery">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-7 w-full" />
                  ))}
                </div>
              }
            >
              <SkillHeatmap skills={skillsQuery.data} onTopicClick={(topic) => startPractice(topic)} />
            </DataState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Recent sessions</h2>
            {activeSessions.length > 0 ? (
              <span className="text-xs text-subtle">{activeSessions.length} active</span>
            ) : null}
          </CardHeader>
          <CardContent>
            <DataState
              isLoading={sessionsQuery.isLoading}
              isError={sessionsQuery.isError}
              error={sessionsQuery.error}
              errorTitle="Unable to load recent sessions"
              onRetry={() => void sessionsQuery.refetch()}
              isEmpty={!sessions.length}
              emptyProps={{
                icon: CalendarCheck,
                title: "No sessions yet",
                description: "Complete your first practice round to build your history.",
                actionLabel: "Start practice",
                onAction: () => startPractice(),
                compact: true
              }}
            >
              {/* Mobile stacked list (< sm) */}
              <div className="divide-y divide-border-default sm:hidden">
                {sessions.map((session) => (
                  <div key={session.id} className="space-y-2.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{getSessionTopicLabel(session)}</p>
                        <p className="text-xs text-subtle">
                          <span className="capitalize">{session.mode}</span> ·{" "}
                          {formatDate(session.started_at)}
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
                            aria-label={`Discard ${getSessionTopicLabel(session)} session`}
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
                                ? resumeSessionRoute(session)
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

              {/* Desktop table (sm+) */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border-default text-xs font-medium text-subtle">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Topic</th>
                      <th className="py-2 pr-3 font-medium">Mode</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">Score</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default">
                    {sessions.map((session) => (
                      <tr key={session.id}>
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
                                title="Discard session"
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
                                    ? resumeSessionRoute(session)
                                    : `/sessions/${session.id}/results`
                                )
                              }
                            >
                              {session.status === "active" ? "Resume" : "View"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>

      {/* Confirm matching active session reuse */}
      <ActiveSessionPrompt
        session={starter.pendingSession}
        startingFresh={starter.isBusy}
        onClose={starter.dismissPrompt}
        onResume={starter.resumeMatch}
        onStartFresh={starter.startFreshFromPrompt}
      />

      {/* Confirm discarding a single active session */}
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
            session as abandoned. Your existing answers and evaluations are kept and won&apos;t be deleted.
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

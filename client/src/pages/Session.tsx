import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Code2, FileText, Send } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Button } from "../components/ui/Button";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { Skeleton } from "../components/ui/Skeleton";
import { TimerBar } from "../components/session/TimerBar";
import { QuestionCard } from "../components/session/QuestionCard";
import { HintButton } from "../components/session/HintButton";
import { AnswerEditor } from "../components/session/AnswerEditor";
import { FeedbackCard } from "../components/feedback/FeedbackCard";
import { useSession } from "../hooks/useSession";
import { useEvaluate } from "../hooks/useEvaluate";
import { useAnswerDraft } from "../hooks/useAnswerDraft";
import { useAuthStore } from "../store/authStore";
import { useSessionStore } from "../store/sessionStore";
import { sessionsService } from "../services/sessions";
import { supabase } from "../lib/supabase";
import type { Evaluation, SessionQuestion } from "../types";

const normalizeEvaluation = (value: unknown): Evaluation => {
  const raw = value as Evaluation & { suggestions?: string[] | string };
  return {
    ...raw,
    suggestions: Array.isArray(raw.suggestions)
      ? raw.suggestions
      : typeof raw.suggestions === "string"
        ? JSON.parse(raw.suggestions)
        : [],
    rubric_breakdown: raw.rubric_breakdown ?? {}
  };
};

export default function Session() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { sessionQuery, answer } = useSession(id);
  const evaluate = useEvaluate();
  const userId = useAuthStore((state) => state.session?.user?.id ?? state.profile?.id ?? null);
  const [feedback, setFeedback] = useState<Evaluation | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [evalErrorMsg, setEvalErrorMsg] = useState<string | null>(null);
  const [failedEvalSqId, setFailedEvalSqId] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [submitRejectedMsg, setSubmitRejectedMsg] = useState<string | null>(null);
  const [workspaceView, setWorkspaceView] = useState<"both" | "written" | "code">("both");
  const currentQuestionIndex = useSessionStore((state) => state.currentQuestionIndex);
  const setCurrentQuestionIndex = useSessionStore((state) => state.setCurrentQuestionIndex);
  const elapsedSeconds = useSessionStore((state) => state.elapsedSeconds);
  const resetTimer = useSessionStore((state) => state.resetTimer);
  const hintRevealed = useSessionStore((state) => state.hintRevealed);

  const questions = useMemo(
    () => (sessionQuery.data?.session_questions ?? []).sort((a, b) => a.order_index - b.order_index),
    [sessionQuery.data?.session_questions]
  );
  const current = questions[currentQuestionIndex] as SessionQuestion | undefined;
  const question = current?.questions;
  const total = Math.max(questions.length, sessionQuery.data?.question_count ?? 1);
  const isVoiceMode = sessionQuery.data?.mode === "voice";
  const isCodingDefault = sessionQuery.data?.mode === "code";
  const isAbandoned = sessionQuery.data?.status === "abandoned";
  const isCompleted = sessionQuery.data?.status === "completed";
  const isSessionClosed = isAbandoned || isCompleted || Boolean(submitRejectedMsg);

  const {
    writtenAnswer,
    setWrittenAnswer,
    codeAnswer,
    setCodeAnswer,
    draftRestored,
    draftSaved,
    conflictedDraft,
    isDirty,
    clearDraft,
    discardDraft,
    keepServerAnswer,
    applyConflictedDraft,
    resetToEmpty
  } = useAnswerDraft({
    userId,
    sessionId: id,
    questionId: question?.id ?? null,
    serverWrittenAnswer: current?.user_answer ?? current?.voice_transcript ?? "",
    serverCodeAnswer: current?.code_answer ?? ""
  });

  useEffect(() => {
    setCurrentQuestionIndex(0);
    setFeedback(null);
    setEvalErrorMsg(null);
    setFailedEvalSqId(null);
    setWorkspaceView("both");
    resetTimer();
  }, [id, resetTimer, setCurrentQuestionIndex]);

  useEffect(() => {
    if (!current?.id) return;
    const channel = supabase
      .channel(`evaluations:${current.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "evaluations",
          filter: `session_question_id=eq.${current.id}`
        },
        (payload) => {
          const nextRow = normalizeEvaluation(payload.new);
          if (nextRow.status === "failed") {
            setLoadingFeedback(false);
            return;
          }
          if (nextRow.status === "completed") {
            setFeedback(nextRow);
            setLoadingFeedback(false);
          }
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [current?.id]);

  const goNext = async () => {
    setFeedback(null);
    setEvalErrorMsg(null);
    setFailedEvalSqId(null);
    resetToEmpty();
    resetTimer();
    if (currentQuestionIndex + 1 >= total && id) {
      setCompleting(true);
      try {
        await sessionsService.complete(id);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["analytics"] }),
          queryClient.invalidateQueries({ queryKey: ["sessions"] })
        ]);
      } catch {
        // Still allow viewing results if already completed.
      } finally {
        setCompleting(false);
      }
      void navigate(`/sessions/${id}/results`);
      return;
    }
    setCurrentQuestionIndex(currentQuestionIndex + 1);
  };

  const hasAnswer = Boolean(writtenAnswer.trim() || (!isVoiceMode && codeAnswer.trim()));

  const runEvaluation = (sessionQuestionId: string) => {
    setLoadingFeedback(true);
    setEvalErrorMsg(null);
    setFailedEvalSqId(null);
    evaluate.mutate(sessionQuestionId, {
      onSuccess: (evaluation) => {
        setFeedback(evaluation);
        setLoadingFeedback(false);
        void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      },
      onError: () => {
        setLoadingFeedback(false);
        setFailedEvalSqId(sessionQuestionId);
        setEvalErrorMsg("Your answer is saved, but we couldn't finish the AI evaluation. Please retry.");
      }
    });
  };

  const submit = () => {
    if (!id || !question || !current || !hasAnswer || isSessionClosed) return;
    setLoadingFeedback(true);
    setEvalErrorMsg(null);
    setFailedEvalSqId(null);
    answer.mutate(
      {
        sessionId: id,
        questionId: question.id,
        userAnswer: !isVoiceMode && writtenAnswer.trim() ? writtenAnswer.trim() : undefined,
        voiceTranscript: isVoiceMode && writtenAnswer.trim() ? writtenAnswer.trim() : undefined,
        codeAnswer: !isVoiceMode && codeAnswer.trim() ? codeAnswer.trim() : undefined,
        timeSpent: elapsedSeconds,
        hintsUsed: hintRevealed ? 1 : 0
      },
      {
        onSuccess: (sessionQuestion) => {
          setSubmitRejectedMsg(null);
          clearDraft();
          runEvaluation(sessionQuestion.id);
        },
        onError: (err: unknown) => {
          setLoadingFeedback(false);
          const maybeStatus = (err as { response?: { status?: number; data?: { error?: string } } })?.response
            ?.status;
          const maybeMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
          if (maybeStatus === 409) {
            setSubmitRejectedMsg(
              maybeMsg ??
                "This session is no longer active and can't accept new answers. Your local draft has been kept so you can copy it."
            );
          }
        }
      }
    );
  };

  if (sessionQuery.isLoading) {
    return (
      <PageWrapper className="bg-canvas">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6 lg:px-8">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </PageWrapper>
    );
  }

  if (sessionQuery.isError || !sessionQuery.data) {
    return (
      <PageWrapper className="bg-canvas">
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6 lg:px-8">
          <QueryErrorBanner
            title="Unable to load practice session"
            error={sessionQuery.error}
            onRetry={() => void sessionQuery.refetch()}
          />
          <Button type="button" variant="outline" onClick={() => navigate("/dashboard")}>
            Back to overview
          </Button>
        </div>
      </PageWrapper>
    );
  }

  if (!questions.length) {
    return (
      <PageWrapper className="bg-canvas">
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-border-default bg-surface p-6 text-center text-sm text-muted">
            This session has no questions assigned yet.
          </div>
          <Button type="button" variant="outline" onClick={() => navigate("/questions")}>
            Browse question bank
          </Button>
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper className="bg-canvas">
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        {isAbandoned || isCompleted || submitRejectedMsg ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span>
              {submitRejectedMsg ??
                (isAbandoned
                  ? "This session was discarded and can't accept new answers or be completed. Any saved draft below is kept so you can copy it."
                  : "This session is already completed and can't accept new answers.")}
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => navigate("/dashboard")}>
              Back to overview
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-[260px]">
            <TimerBar current={currentQuestionIndex + 1} total={total} />
          </div>
          {!isVoiceMode ? (
            <div
              role="group"
              aria-label="Answer workspace layout"
              className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border-default bg-surface p-1 text-xs font-medium"
            >
              <button
                type="button"
                aria-pressed={workspaceView === "both"}
                onClick={() => setWorkspaceView("both")}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-md px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  workspaceView === "both"
                    ? "bg-blue-600 text-white"
                    : "text-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                Split view
              </button>
              <button
                type="button"
                aria-pressed={workspaceView === "code"}
                onClick={() => setWorkspaceView("code")}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-md px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  workspaceView === "code"
                    ? "bg-blue-600 text-white"
                    : "text-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                Code
              </button>
              <button
                type="button"
                aria-pressed={workspaceView === "written"}
                onClick={() => setWorkspaceView("written")}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-md px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  workspaceView === "written"
                    ? "bg-blue-600 text-white"
                    : "text-muted hover:bg-surface-muted hover:text-ink"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Written
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[0.88fr_1.12fr]">
          <div className="min-w-0 space-y-5">
            {question ? <QuestionCard question={question} /> : null}
            {question ? <HintButton hint={question.hint} /> : null}
            {loadingFeedback ? (
              <div className="rounded-xl border border-border-default bg-surface p-5 shadow-xs">
                <Skeleton className="h-10 w-48" />
                <Skeleton className="mt-4 h-44 w-full" />
              </div>
            ) : null}
            {evalErrorMsg && failedEvalSqId ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                <span>{evalErrorMsg}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={evaluate.isPending}
                  onClick={() => runEvaluation(failedEvalSqId)}
                >
                  Retry evaluation
                </Button>
              </div>
            ) : null}
            {feedback ? <FeedbackCard evaluation={feedback} onNext={goNext} /> : null}
          </div>

          <div className="min-w-0 space-y-4">
            {conflictedDraft ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <span>
                  A newer answer was saved on another device. Your older local draft wasn&apos;t applied.
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={keepServerAnswer}
                    className="text-xs font-semibold underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100"
                  >
                    Keep server answer
                  </button>
                  <button
                    type="button"
                    onClick={applyConflictedDraft}
                    className="text-xs font-semibold underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100"
                  >
                    Use my draft
                  </button>
                </div>
              </div>
            ) : draftRestored ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200"
              >
                <span>Unsaved draft restored from this device.</span>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="text-xs font-semibold underline underline-offset-2 hover:text-blue-700 dark:hover:text-blue-100"
                >
                  Discard draft
                </button>
              </div>
            ) : null}

            {isVoiceMode ? (
              <AnswerEditor mode="voice" value={writtenAnswer} onChange={setWrittenAnswer} />
            ) : (
              <>
                {isCodingDefault ? (
                  <>
                    {workspaceView !== "written" ? (
                      <section className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <Code2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                            Code answer
                          </h2>
                          <span className="text-xs text-muted">AI-reviewed code workspace</span>
                        </div>
                        <AnswerEditor
                          mode="code"
                          question={question}
                          value={codeAnswer}
                          onChange={setCodeAnswer}
                        />
                      </section>
                    ) : null}

                    {workspaceView !== "code" ? (
                      <section className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <FileText
                              className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            Written answer (approach &amp; complexity)
                          </h2>
                          <span className="text-xs text-muted">Submitted together with code</span>
                        </div>
                        <AnswerEditor
                          mode="practice"
                          value={writtenAnswer}
                          onChange={setWrittenAnswer}
                          placeholder="Explain your algorithm, edge cases, and Big-O time & space complexity..."
                        />
                      </section>
                    ) : null}
                  </>
                ) : (
                  <>
                    {workspaceView !== "code" ? (
                      <section className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <FileText
                              className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            Written answer
                          </h2>
                          <span className="text-xs text-muted">Structured explanation &amp; trade-offs</span>
                        </div>
                        <AnswerEditor
                          mode="practice"
                          value={writtenAnswer}
                          onChange={setWrittenAnswer}
                          placeholder="Structure your written response: core architecture/approach, trade-offs, scalability, and concrete metrics..."
                        />
                      </section>
                    ) : null}

                    {workspaceView !== "written" ? (
                      <section className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                            <Code2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                            Code &amp; SQL answer
                          </h2>
                          <span className="text-xs text-muted">Optional implementation or query</span>
                        </div>
                        <AnswerEditor
                          mode="code"
                          question={question}
                          value={codeAnswer}
                          onChange={setCodeAnswer}
                        />
                      </section>
                    ) : null}
                  </>
                )}
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={goNext}
                  loading={completing}
                  disabled={isAbandoned && currentQuestionIndex + 1 >= total}
                >
                  {currentQuestionIndex + 1 >= total ? "Finish session" : "Skip"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                {isDirty && draftSaved ? (
                  <span className="text-xs text-muted">Draft saved on this device</span>
                ) : null}
              </div>
              <Button
                type="button"
                className="min-h-[44px]"
                onClick={submit}
                loading={answer.isPending || evaluate.isPending || loadingFeedback}
                disabled={!hasAnswer || completing || isSessionClosed}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Submit for grading
              </Button>
            </div>
          </div>
        </div>
      </div>
    </PageWrapper>
  );
}

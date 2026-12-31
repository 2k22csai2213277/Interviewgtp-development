import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, Eye, Share2 } from "lucide-react";
import { useParams, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Card, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { Skeleton } from "../components/ui/Skeleton";
import { ScoreRing } from "../components/feedback/ScoreRing";
import { sessionsService } from "../services/sessions";
import { formatDate, formatTopic, roundScore, scoreColor } from "../lib/utils";
import { createTextPdfBlob, downloadTextPdf } from "../lib/pdf";
import type { Evaluation, HiringVerdict, MockScorecard } from "../types";

export const LOW_SCORE_THRESHOLD = 70;

const pickEvaluation = (raw: Evaluation[] | Evaluation | null | undefined): Evaluation | undefined => {
  if (!raw) return undefined;
  return Array.isArray(raw) ? (raw.find((item) => item.status === "completed") ?? raw[0]) : raw;
};

const hasNumericScore = (score: number | null | undefined): score is number =>
  typeof score === "number" && Number.isFinite(score);

const verdictTone = (verdict?: HiringVerdict) => {
  if (verdict === "Hire") return "emerald" as const;
  if (verdict === "Lean Hire") return "amber" as const;
  return "red" as const;
};

const modeLabel = (mode?: string | null) => {
  if (mode === "mock") return "Mock Room";
  if (mode === "voice") return "Voice Practice";
  if (mode === "code") return "Coding";
  return "Practice";
};

export default function SessionResults() {
  const { id } = useParams();
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [shareReady, setShareReady] = useState(false);
  const [retryingScorecard, setRetryingScorecard] = useState(false);
  const query = useQuery({
    queryKey: ["sessions", id ?? "results", { view: "results" }],
    enabled: Boolean(id),
    queryFn: () => sessionsService.results(id as string),
    refetchInterval: (q) => {
      const s = q.state.data;
      const scStatus = typeof s?.metadata?.scorecardStatus === "string" ? s.metadata.scorecardStatus : null;
      return s?.mode === "mock" &&
        (scStatus === "queued" || scStatus === "processing" || scStatus === "pending")
        ? 4000
        : false;
    }
  });

  const session = query.data;
  const questions = session?.session_questions ?? [];
  const scorecard = (session?.metadata?.scorecard ?? null) as MockScorecard | null;
  const scorecardStatus =
    typeof session?.metadata?.scorecardStatus === "string" ? session.metadata.scorecardStatus : null;
  const scorecardError =
    typeof session?.metadata?.scorecardError === "string" ? session.metadata.scorecardError : null;

  const { scoredCount, weakestAreas } = useMemo(() => {
    const tagTotals = new Map<string, { sum: number; count: number }>();
    let totalScored = 0;

    for (const item of questions) {
      const evaluation = pickEvaluation(item.evaluations);
      if (!evaluation || evaluation.status !== "completed" || !hasNumericScore(evaluation.score)) continue;
      totalScored += 1;
      const tags = item.questions?.tags ?? [];
      for (const rawTag of tags) {
        const key = rawTag.trim().toLowerCase();
        if (!key) continue;
        const prev = tagTotals.get(key) ?? { sum: 0, count: 0 };
        tagTotals.set(key, { sum: prev.sum + evaluation.score, count: prev.count + 1 });
      }
    }

    const low = Array.from(tagTotals.entries())
      .map(([tag, stats]) => ({
        tag,
        avgScore: stats.sum / stats.count
      }))
      .filter((entry) => entry.avgScore < LOW_SCORE_THRESHOLD)
      .sort((a, b) => a.avgScore - b.avgScore)
      .slice(0, 3);

    return { scoredCount: totalScored, weakestAreas: low };
  }, [questions]);

  const handleRetryScorecard = async () => {
    if (!id) return;
    setRetryingScorecard(true);
    try {
      await sessionsService.retryScorecard(id);
      toast.success("Retrying scorecard generation...");
      await query.refetch();
    } catch {
      toast.error("Unable to retry scorecard right now.");
    } finally {
      setRetryingScorecard(false);
    }
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const generateShareCard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0B1428";
    ctx.fillRect(0, 0, 900, 500);
    ctx.fillStyle = "#F5F8FF";
    ctx.font = "bold 48px Arial";
    ctx.fillText("InterviewGPT Result", 60, 90);
    ctx.font = "bold 96px Arial";
    ctx.fillText(
      hasNumericScore(session?.overall_score) ? `${roundScore(session.overall_score)}%` : "Not scored",
      60,
      230
    );
    ctx.font = "28px Arial";
    ctx.fillText(`${modeLabel(session?.mode)} session`, 60, 300);
    ctx.fillStyle = "#3158EB";
    ctx.fillRect(60, 360, 420, 18);
    setShareReady(true);
    toast.success("Share card generated below");
  };

  const buildReportLines = () => {
    if (!session) return [];
    const integrityEvents = Array.isArray(session.metadata?.integrityEvents)
      ? session.metadata.integrityEvents
      : [];
    const lines = [
      `Session: ${modeLabel(session.mode)}`,
      ...(scorecard
        ? [`Hiring verdict: ${scorecard.verdict}`, `Committee summary: ${scorecard.overallSummary}`]
        : []),
      `Date: ${formatDate(session.completed_at ?? session.started_at)}`,
      `Overall score: ${hasNumericScore(session.overall_score) ? `${roundScore(session.overall_score)}%` : "Not scored"}`,
      `Questions: ${questions.length}`,
      `Focus events: ${integrityEvents.length}`,
      "",
      "Per-question feedback"
    ];

    questions.forEach((item, index) => {
      const evaluation = pickEvaluation(item.evaluations);
      const scoreText = hasNumericScore(evaluation?.score)
        ? `${roundScore(evaluation.score)}%`
        : "Not scored";
      lines.push(
        "",
        `${index + 1}. ${item.questions?.title ?? "Question"}`,
        item.questions?.body ? `Prompt: ${item.questions.body}` : "",
        `Your answer: ${item.user_answer ?? item.voice_transcript ?? item.code_answer ?? "No answer saved"}`,
        `Score: ${scoreText}`,
        `Status: ${evaluation?.status ?? "not evaluated"}`,
        `Strengths: ${evaluation?.strengths ?? "No strengths recorded."}`,
        `Gaps: ${evaluation?.gaps ?? "No gaps recorded."}`,
        `Suggestions: ${(evaluation?.suggestions ?? []).join("; ") || "No suggestions recorded."}`
      );
    });

    if (integrityEvents.length) {
      lines.push("", "Focus tracking log");
      integrityEvents.forEach((event, index) => {
        const item = event as { type?: string; label?: string; createdAt?: string };
        lines.push(`${index + 1}. ${item.label ?? item.type ?? "Focus event"} - ${item.createdAt ?? ""}`);
      });
    }

    return lines;
  };

  const downloadPdfReport = () => {
    if (!session) return;
    downloadTextPdf({
      filename: `interviewgpt-${session.id}.pdf`,
      title: "InterviewGPT Report",
      lines: buildReportLines()
    });
    toast.success("PDF report downloaded");
  };

  const viewPdfReport = () => {
    if (!session) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const blob = createTextPdfBlob({
      title: "InterviewGPT Report",
      lines: buildReportLines()
    });
    setPreviewUrl(URL.createObjectURL(blob));
    toast.success("PDF preview generated");
  };

  return (
    <PageWrapper className="bg-canvas">
      <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {query.isLoading ? (
          <>
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-72 w-full" />
          </>
        ) : query.isError || !session ? (
          <div className="space-y-4">
            <QueryErrorBanner
              title="Unable to load session results"
              error={query.error}
              onRetry={() => void query.refetch()}
            />
            <Button type="button" variant="outline" onClick={() => navigate("/dashboard")}>
              Back to overview
            </Button>
          </div>
        ) : (
          <>
            <Card>
              <CardContent className="grid gap-6 md:grid-cols-[180px_1fr] md:items-center">
                <div className="flex justify-center md:justify-start">
                  <ScoreRing score={session.overall_score} size={160} />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    Session complete
                  </h1>
                  <p className="mt-2 text-sm text-muted">
                    {formatDate(session.completed_at ?? session.started_at)} · {modeLabel(session.mode)} ·{" "}
                    {questions.length} {questions.length === 1 ? "question" : "questions"}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Button type="button" className="min-h-[44px]" onClick={() => navigate("/questions")}>
                      {weakestAreas.length > 0 ? "Practice weak topics" : "Continue practicing"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={generateShareCard}
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share result
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {scorecard ? (
              <Card>
                <CardContent className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-ink">Hiring Committee Scorecard</h2>
                      <p className="mt-1 text-sm text-muted">Generated by {scorecard.modelUsed}</p>
                    </div>
                    <Badge tone={verdictTone(scorecard.verdict)} className="px-3 py-1 text-sm font-semibold">
                      {scorecard.verdict}
                    </Badge>
                  </div>

                  <p className="text-sm leading-6 text-ink">{scorecard.overallSummary}</p>

                  {scorecard.redFlags.length ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                      <div className="font-semibold">Red flags detected</div>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {scorecard.redFlags.map((flag, idx) => (
                          <li key={idx}>{flag}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                        Key strengths
                      </h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-emerald-950 dark:text-emerald-100">
                        {scorecard.strengths.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
                      <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                        Focus improvements
                      </h3>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-950 dark:text-amber-100">
                        {scorecard.improvements.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {scorecard.questionComparisons.length ? (
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-ink">What you said vs. top 1% answer</h3>
                      {scorecard.questionComparisons.map((item, idx) => (
                        <div
                          key={idx}
                          className="space-y-3 rounded-xl border border-border-default bg-surface-muted p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-ink">
                              {idx + 1}. {item.questionTitle}
                            </span>
                            {hasNumericScore(item.score) ? (
                              <span
                                className={`rounded-full border px-2 py-0.5 font-mono text-xs font-semibold ${scoreColor(item.score)}`}
                              >
                                {roundScore(item.score)}
                              </span>
                            ) : null}
                          </div>
                          <div className="grid gap-3 text-sm leading-6 md:grid-cols-2">
                            <div className="rounded-lg border border-border-default bg-surface p-3">
                              <div className="text-xs font-semibold text-muted">What you said</div>
                              <p className="mt-1 text-ink">{item.whatYouSaid}</p>
                            </div>
                            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/60 dark:bg-blue-950/30">
                              <div className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                                Top 1% answer
                              </div>
                              <p className="mt-1 text-ink">{item.topPercentAnswer}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : session.mode === "mock" && scorecardStatus === "failed" ? (
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-red-700 dark:text-red-300">
                      Scorecard unavailable
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {scorecardError ?? "We couldn't generate your Hiring Committee Scorecard."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="min-h-[44px]"
                    loading={retryingScorecard}
                    onClick={() => void handleRetryScorecard()}
                  >
                    Retry scorecard
                  </Button>
                </CardContent>
              </Card>
            ) : session.mode === "mock" &&
              (scorecardStatus === "queued" ||
                scorecardStatus === "processing" ||
                scorecardStatus === "pending") ? (
              <Card>
                <CardContent className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      Generating Hiring Committee Scorecard...
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      Your evaluation is queued and this page refreshes automatically.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardContent className="space-y-3">
                <h2 className="text-base font-semibold text-ink">Question feedback</h2>
                {questions.map((item) => {
                  const evaluation = pickEvaluation(item.evaluations);
                  const expanded = open === item.id;
                  const scorePresent = hasNumericScore(evaluation?.score);
                  return (
                    <div key={item.id} className="rounded-xl border border-border-default bg-surface">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        className="flex min-h-[48px] w-full items-center justify-between gap-4 rounded-xl p-4 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                        onClick={() => setOpen(expanded ? null : item.id)}
                      >
                        <span className="min-w-0 font-semibold text-ink">
                          {item.questions?.title ?? "Question"}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {scorePresent ? (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${scoreColor(evaluation.score)}`}
                            >
                              {roundScore(evaluation.score)}%
                            </span>
                          ) : (
                            <span className="rounded-full border border-border-default bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-muted">
                              Not scored
                            </span>
                          )}
                          <ChevronDown
                            className={`h-4 w-4 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
                            aria-hidden="true"
                          />
                        </span>
                      </button>
                      {expanded && evaluation ? (
                        <div className="space-y-3 border-t border-border-default p-4 text-sm leading-6 text-ink">
                          <p>
                            <strong>Strengths:</strong> {evaluation.strengths}
                          </p>
                          <p>
                            <strong>Gaps:</strong> {evaluation.gaps}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {(item.questions?.tags ?? []).slice(0, 3).map((tag) => (
                              <Badge key={tag} tone="indigo">
                                {formatTopic(tag)}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      {weakestAreas.length > 0 ? "Your weakest areas this session" : "Session report"}
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {weakestAreas.length > 0
                        ? `Topics scoring below ${LOW_SCORE_THRESHOLD}% in this session.`
                        : scoredCount > 0
                          ? `Strong session — all evaluated topics scored ${LOW_SCORE_THRESHOLD}% or higher.`
                          : "No scored answers in this session yet."}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" className="min-h-[44px]" onClick={viewPdfReport}>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      View PDF
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={downloadPdfReport}
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Download PDF
                    </Button>
                  </div>
                </div>
                {weakestAreas.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {weakestAreas.map((area) => (
                      <Badge key={area.tag} tone={area.avgScore < 60 ? "red" : "amber"}>
                        {formatTopic(area.tag)} · {roundScore(area.avgScore)}%
                      </Badge>
                    ))}
                  </div>
                ) : null}
                {previewUrl ? (
                  <div className="mt-5 overflow-hidden rounded-xl border border-border-default bg-surface-muted">
                    <div className="border-b border-border-default px-4 py-3 text-sm font-semibold text-ink">
                      PDF report preview
                    </div>
                    <iframe
                      title="InterviewGPT PDF report preview"
                      src={previewUrl}
                      className="h-[560px] w-full bg-white"
                    />
                  </div>
                ) : null}
                <canvas
                  ref={canvasRef}
                  width="900"
                  height="500"
                  className={shareReady ? "mt-5 w-full rounded-xl border border-border-default" : "hidden"}
                />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </PageWrapper>
  );
}

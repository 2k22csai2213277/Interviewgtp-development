import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Info,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Timer
} from "lucide-react";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { QueryErrorBanner } from "../components/ui/QueryErrorBanner";
import { VoiceMark } from "../components/ui/VoiceMark";
import { useSpeechRecognition, type SpeechStatus } from "../hooks/useSpeechRecognition";
import { useAuth } from "../hooks/useAuth";
import { questionsService } from "../services/questions";
import { formatTopic } from "../lib/utils";
import type { Question } from "../types";

const CUSTOM_PROMPT_ID = "custom-prompt";

const draftKey = (userId: string, qId: string) => `interviewgpt:voice-draft:${userId}:${qId}`;
const lastQuestionKey = (userId: string) => `interviewgpt:voice-last-q:${userId}`;

const readStorage = (key: string): string => {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};

const writeStorage = (key: string, value: string): boolean => {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
};

const formatTimer = (secs: number) =>
  `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

const STATUS_META: Record<SpeechStatus, { label: string; dot: string; box: string }> = {
  idle: {
    label: "Ready — click Speak or type below",
    dot: "bg-slate-400",
    box: "border-border-default bg-surface-muted/50 text-ink"
  },
  listening: {
    label: "Listening… speak clearly",
    dot: "bg-red-500 motion-safe:animate-pulse",
    box: "border-blue-500/40 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100"
  },
  stopped: {
    label: "Stopped — review or edit your transcript below",
    dot: "bg-emerald-500",
    box: "border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
  },
  denied: {
    label: "Microphone access denied — typing still works",
    dot: "bg-amber-500",
    box: "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
  },
  unsupported: {
    label: "Speech recognition isn't supported here — typing still works",
    dot: "bg-amber-500",
    box: "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
  },
  error: {
    label: "Voice input paused — your transcript is preserved",
    dot: "bg-amber-500",
    box: "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
  }
};

const CUSTOM_QUESTION: Question = {
  id: CUSTOM_PROMPT_ID,
  title: "Open practice prompt",
  body: "Pick any interview question you want to rehearse aloud, or introduce yourself for a role you're targeting.",
  difficulty: "medium",
  tags: ["general"],
  company_tags: null,
  avg_score: null,
  attempt_count: null,
  hint: null,
  is_premium: false,
  categories: { id: "custom", name: "General", slug: "general" }
};

export default function VoiceSession() {
  const { profile } = useAuth();
  const userId = profile?.id ?? "anon";

  const [selectedId, setSelectedId] = useState<string>(
    () => readStorage(lastQuestionKey(userId)) || CUSTOM_PROMPT_ID
  );
  const [transcript, setTranscript] = useState<string>(() => readStorage(draftKey(userId, selectedId)));
  const [savedLocally, setSavedLocally] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [copied, setCopied] = useState(false);

  const questionsQuery = useQuery({
    queryKey: ["voice", "questions"],
    queryFn: () => questionsService.list({ section: "written", limit: 30, cursor: 0 }),
    staleTime: 5 * 60_000
  });

  const options = useMemo(() => {
    const loaded = questionsQuery.data?.questions ?? [];
    return [CUSTOM_QUESTION, ...loaded];
  }, [questionsQuery.data?.questions]);

  const activeIndex = Math.max(
    0,
    options.findIndex((q) => q.id === selectedId)
  );
  const activeQuestion = options[activeIndex] ?? CUSTOM_QUESTION;

  const persistDraft = (qId: string, text: string) => {
    const ok = writeStorage(draftKey(userId, qId), text);
    setSavedLocally(ok && Boolean(text.trim()));
  };

  const speech = useSpeechRecognition((next) => {
    setTranscript(next);
    persistDraft(selectedId, next);
  });

  // Sync restored draft into the speech hook on mount and when user/question changes
  useEffect(() => {
    const saved = readStorage(draftKey(userId, selectedId));
    setTranscript(saved);
    setSavedLocally(Boolean(saved.trim()));
    speech.syncText(saved);
    // Stop mic on pagehide / beforeunload as well as unmount
    const handleUnload = () => speech.stop();
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [selectedId, userId]);

  useEffect(() => {
    if (!speech.listening) return undefined;
    const id = window.setInterval(() => setElapsedSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [speech.listening]);

  const switchQuestion = (nextId: string) => {
    if (nextId === selectedId) return;
    speech.stop();
    setElapsedSeconds(0);
    setSelectedId(nextId);
    writeStorage(lastQuestionKey(userId), nextId);
  };

  const handleManualEdit = (nextText: string) => {
    setTranscript(nextText);
    speech.syncText(nextText);
    persistDraft(selectedId, nextText);
  };

  const handleToggleMic = () => {
    if (speech.listening) {
      speech.stop();
    } else {
      speech.syncText(transcript);
      speech.start();
    }
  };

  const handleClear = () => {
    speech.reset();
    setTranscript("");
    setElapsedSeconds(0);
    writeStorage(draftKey(userId, selectedId), "");
    setSavedLocally(false);
  };

  const handleCopy = async () => {
    if (!transcript.trim()) return;
    try {
      await navigator.clipboard.writeText(transcript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in some environments.
    }
  };

  const statusMeta = STATUS_META[speech.status];
  const words = countWords(transcript);

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="max-w-4xl space-y-5">
        <PageHeader
          title="Voice Practice"
          description="Pick a question, speak or type your answer, then stop to review and refine the transcript."
        />

        {questionsQuery.isError ? (
          <QueryErrorBanner
            title="Could not load practice questions"
            error={questionsQuery.error}
            onRetry={() => void questionsQuery.refetch()}
          />
        ) : null}

        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="voice-question-select" className="text-sm font-medium text-ink">
                Question to practice
              </label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={activeIndex <= 0}
                  onClick={() => switchQuestion(options[Math.max(0, activeIndex - 1)].id)}
                  aria-label="Previous question"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Prev
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={activeIndex >= options.length - 1}
                  onClick={() => switchQuestion(options[Math.min(options.length - 1, activeIndex + 1)].id)}
                  aria-label="Next question"
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <select
              id="voice-question-select"
              value={activeQuestion.id}
              onChange={(event) => switchQuestion(event.target.value)}
              className="h-11 w-full rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            >
              {options.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title}
                </option>
              ))}
            </select>

            <div className="rounded-xl border border-border-default bg-surface-muted/50 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="gray">{activeQuestion.categories?.name ?? "General"}</Badge>
                <Badge
                  tone={
                    activeQuestion.difficulty === "easy"
                      ? "emerald"
                      : activeQuestion.difficulty === "hard"
                        ? "red"
                        : "amber"
                  }
                  className="capitalize"
                >
                  {activeQuestion.difficulty}
                </Badge>
                {(activeQuestion.tags ?? [])
                  .filter(
                    (tag) =>
                      !tag.startsWith("edition-") &&
                      formatTopic(tag).toLowerCase() !==
                        (activeQuestion.categories?.name ?? "General").toLowerCase()
                  )
                  .slice(0, 2)
                  .map((tag) => (
                    <span key={tag} className="rounded bg-surface px-2 py-0.5 text-xs text-muted">
                      {formatTopic(tag)}
                    </span>
                  ))}
              </div>
              <h2 className="text-base font-semibold text-ink">{activeQuestion.title}</h2>
              <p className="whitespace-pre-line text-sm leading-6 text-muted">{activeQuestion.body}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-col items-center justify-center rounded-xl border border-border-default bg-blue-50/60 py-4 dark:bg-blue-950/40">
              <VoiceMark size={92} state={speech.listening ? "listening" : "idle"} />
              <p className="mt-2 text-xs font-semibold text-accent-text">
                {speech.listening ? "Listening to your answer…" : "Ready when you are"}
              </p>
            </div>

            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm font-medium ${statusMeta.box}`}
              role="status"
              aria-live="polite"
            >
              <span className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
                {statusMeta.label}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                {formatTimer(elapsedSeconds)}
              </span>
            </div>

            {speech.error && speech.status !== "unsupported" ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
              >
                <span className="flex items-center gap-2">
                  <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {speech.error}
                </span>
                <button type="button" onClick={speech.clearError} className="underline">
                  Dismiss
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={speech.listening ? "danger" : "primary"}
                className="min-h-[44px]"
                disabled={!speech.supported}
                onClick={handleToggleMic}
              >
                {speech.listening ? (
                  <>
                    <Square className="h-4 w-4" aria-hidden="true" />
                    Stop &amp; review
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    {transcript.trim() ? "Resume speaking" : "Start speaking"}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={handleCopy}
                disabled={!transcript.trim()}
              >
                {copied ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copied ? "Copied" : "Copy transcript"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={handleClear}
                disabled={!transcript && elapsedSeconds === 0}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Clear
              </Button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <label htmlFor="voice-transcript" className="font-medium text-ink">
                  Transcript &amp; notes
                </label>
                <span>
                  {words} {words === 1 ? "word" : "words"}
                  {savedLocally ? " · Saved on this device" : ""}
                </span>
              </div>
              <textarea
                id="voice-transcript"
                rows={8}
                value={transcript}
                onChange={(event) => handleManualEdit(event.target.value)}
                placeholder="Click Start speaking to dictate, or type your answer here. Edits stay safe if you pause or refresh."
                className="w-full resize-y rounded-xl border border-border-default bg-surface p-4 text-sm leading-6 text-ink placeholder:text-muted outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-border-default bg-surface-muted/40 px-3 py-2.5 text-xs leading-5 text-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <p>
                Speech recognition is provided by your browser and may send audio to your browser
                provider&apos;s servers to transcribe it. InterviewGPT does not store audio files; your
                transcript draft is saved in this browser on your device.
              </p>
            </div>
          </CardContent>
        </Card>
      </PageContainer>
    </PageWrapper>
  );
}

import { useEffect, useState } from "react";
import { ArrowRight, RotateCcw, Sparkles, Volume2, VolumeX } from "lucide-react";
import { VoiceMark, type VoiceMarkState } from "../ui/VoiceMark";
import { Modal } from "../ui/Modal";
import { cn } from "../../lib/utils";

interface DemoPrompt {
  id: string;
  phase: string;
  question: string;
  sampleAnswer: string;
  feedbackScore: string;
  feedbackSummary: string;
  strengths: string[];
  improve: string;
}

const DEMO_PROMPTS: DemoPrompt[] = [
  {
    id: "cache",
    phase: "System Design · Pushback",
    question:
      "You mentioned Redis cut API latency. How do you prevent a cache stampede when a hot key expires under peak traffic?",
    sampleAnswer:
      "We combined singleflight request coalescing with randomized TTL jitter (±15%) and stale-while-revalidate so only one worker recomputes the value while others serve the slightly stale entry.",
    feedbackScore: "84 / 100",
    feedbackSummary: "Hire · Strong mitigation strategy with clear failure isolation.",
    strengths: [
      "Named three complementary layers (singleflight, TTL jitter, stale-while-revalidate)",
      "Addressed thundering-herd recovery without dropping reads"
    ],
    improve:
      "Add your p99 baseline before/after caching and note what happens if Redis itself becomes unavailable."
  },
  {
    id: "ownership",
    phase: "Behavioral · Ownership",
    question:
      "Tell me about a production incident where your initial assumption was wrong. How did you course-correct?",
    sampleAnswer:
      "During a checkout spike I assumed our database CPU caused 504s. Checking p95 traces showed a downstream webhook retry loop saturating our worker pool. I disabled non-critical retries, added exponential backoff with jitter, and separated critical payment queues.",
    feedbackScore: "88 / 100",
    feedbackSummary: "Hire · Crisp signal using observable metrics to pivot quickly.",
    strengths: [
      "Verified hypotheses with tracing instead of guessing",
      "Paired immediate containment with a durable architectural fix"
    ],
    improve: "Close with the measurable recovery time (MTTR) and follow-up runbook change."
  },
  {
    id: "sql",
    phase: "Databases · Core Drilling",
    question:
      "A paginated query on 10 million rows gets slower after page 500. Why does that happen and how would you redesign it?",
    sampleAnswer:
      "OFFSET scans and discards every preceding row before returning the page. Switching to keyset (cursor) pagination using an indexed tuple like (created_at, id) keeps reads O(log n) regardless of page depth.",
    feedbackScore: "86 / 100",
    feedbackSummary: "Hire · Accurate diagnosis with the standard production replacement.",
    strengths: [
      "Explained the hidden scan cost of deep OFFSET queries",
      "Specified a deterministic tie-breaker (created_at, id)"
    ],
    improve: "Mention UX trade-offs when users expect arbitrary page jumps instead of Next/Previous."
  }
];

function useOptionalTts() {
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined";
  const [speaking, setSpeaking] = useState(false);

  const stop = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const speak = (text: string) => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => () => stop(), []);

  return { supported, speaking, speak, stop };
}

interface InterviewDemoProps {
  compact?: boolean;
  className?: string;
}

export const InterviewDemo = ({ compact = true, className }: InterviewDemoProps) => {
  const [index, setIndex] = useState(0);
  const [showSample, setShowSample] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const tts = useOptionalTts();

  const current = DEMO_PROMPTS[index] ?? DEMO_PROMPTS[0];
  const isLast = index === DEMO_PROMPTS.length - 1;
  const orbState: VoiceMarkState = tts.speaking ? "speaking" : showFeedback ? "idle" : "listening";

  const resetViews = () => {
    tts.stop();
    setShowSample(false);
    setShowFeedback(false);
  };

  const handleNext = () => {
    resetViews();
    setIndex((prev) => (prev + 1) % DEMO_PROMPTS.length);
  };

  const handleRestart = () => {
    resetViews();
    setIndex(0);
  };

  const toggleSpeak = () => {
    if (tts.speaking) {
      tts.stop();
    } else {
      tts.speak(current.question);
    }
  };

  return (
    <div className={cn(compact ? "summit-hero-preview" : "rounded-2xl bg-surface p-2", className)}>
      {/* Top status bar */}
      <div className="flex items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Mock interview</span>
        </div>
        <div className="flex items-center gap-2">
          {tts.supported ? (
            <button
              type="button"
              onClick={toggleSpeak}
              aria-label={tts.speaking ? "Stop reading question" : "Listen to question"}
              title={tts.speaking ? "Stop audio" : "Play sample voice"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border-default bg-surface text-muted transition-colors hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {tts.speaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          ) : null}
          <span className="rounded-full border border-border-default bg-surface-muted px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted">
            Question {index + 1} of {DEMO_PROMPTS.length}
          </span>
        </div>
      </div>

      {/* Signature Zara AI VoiceMark */}
      <div className="flex flex-col items-center py-2">
        <VoiceMark size={compact ? 142 : 164} state={orbState} />
        <p className="mt-2.5 text-[12px] font-semibold tracking-[0.02em] text-accent-text">
          Zara · AI Interviewer
        </p>
        <p className="mt-0.5 text-[11px] text-subtle">{current.phase}</p>
      </div>

      {/* Question / Feedback Content */}
      <div className="mt-4 space-y-3 border-t border-border-default pt-4">
        <p className="text-[15px] font-medium leading-[1.52] tracking-[-0.01em] text-ink">
          “{current.question}”
        </p>

        {showSample ? (
          <div className="rounded-xl border border-border-default bg-surface-muted p-3.5 text-[13px] leading-relaxed text-muted">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle">
              Example candidate answer
            </span>
            {current.sampleAnswer}
          </div>
        ) : null}

        {showFeedback ? (
          <div className="rounded-xl border border-blue-200 bg-accent-soft p-3.5 text-[13px] dark:border-blue-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-text">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Example rubric feedback
              </span>
              <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {current.feedbackScore}
              </span>
            </div>
            <p className="mt-2 font-medium text-ink">{current.feedbackSummary}</p>
            <ul className="mt-2 space-y-1 text-[12px] text-muted">
              {current.strengths.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
            <p className="mt-2 border-t border-blue-200/70 pt-2 text-[12px] text-muted dark:border-blue-800/70">
              <strong className="text-ink">Next push:</strong> {current.improve}
            </p>
          </div>
        ) : null}
      </div>

      {/* Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSample((prev) => !prev)}
            className={cn(
              "min-h-[34px] rounded-full border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
              showSample
                ? "border-blue-600 bg-accent-soft text-accent-text"
                : "border-border-default bg-surface text-muted hover:border-border-strong hover:text-ink"
            )}
          >
            {showSample ? "Hide sample" : "Sample answer"}
          </button>
          <button
            type="button"
            onClick={() => setShowFeedback((prev) => !prev)}
            className={cn(
              "min-h-[34px] rounded-full border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
              showFeedback
                ? "border-blue-600 bg-accent-soft text-accent-text"
                : "border-border-default bg-surface text-muted hover:border-border-strong hover:text-ink"
            )}
          >
            {showFeedback ? "Hide feedback" : "View feedback"}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {index > 0 || showSample || showFeedback ? (
            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart demo"
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border border-border-default text-muted transition-colors hover:border-border-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-blue-600 px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {isLast ? "Restart" : "Next question"}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Transparent prepared-example note */}
      <p className="mt-3 text-center text-[11px] leading-4 text-subtle">
        Prepared interactive preview · Not a personalized AI evaluation
      </p>
    </div>
  );
};

interface InterviewDemoModalProps {
  open: boolean;
  onClose: () => void;
}

export const InterviewDemoModal = ({ open, onClose }: InterviewDemoModalProps) => (
  <Modal open={open} onClose={onClose} title="Interactive Zara Mock Preview">
    <InterviewDemo compact={false} />
  </Modal>
);

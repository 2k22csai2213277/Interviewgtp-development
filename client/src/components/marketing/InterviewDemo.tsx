import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Lightbulb, Sparkles, Volume2, VolumeX } from "lucide-react";
import { VoiceMark, type VoiceMarkState } from "../ui/VoiceMark";
import { Modal } from "../ui/Modal";
import { cn } from "../../lib/utils";

interface DemoPrompt {
  id: string;
  question: string;
  sampleAnswer: string;
  feedbackSummary: string;
  improve: string;
}

const DEMO_PROMPTS: DemoPrompt[] = [
  {
    id: "project",
    question: "Tell me about a project you’re proud of. What was your role?",
    sampleAnswer:
      "I led the caching redesign for our checkout API. I profiled our slowest queries, introduced singleflight coalescing with TTL jitter in Redis, and rolled it out behind a feature flag—bringing p99 latency from 420ms to 38ms.",
    feedbackSummary:
      "Clear ownership and strong metric delta. You framed the problem, technical decision, and measurable outcome concisely.",
    improve:
      "Add one sentence on how you handled Redis fallback so an interviewer knows you designed for failure."
  },
  {
    id: "incident",
    question: "Describe a production bug where your first guess was wrong. What changed?",
    sampleAnswer:
      "During a traffic spike I assumed database CPU caused 504s. Tracing showed a webhook retry loop saturating our worker pool. I paused non-critical retries, added exponential backoff with jitter, and isolated payment queues.",
    feedbackSummary:
      "Great debugging discipline—using traces to disprove an assumption and pairing containment with a durable fix.",
    improve: "Close with total recovery time and the alert or runbook added afterward."
  },
  {
    id: "pagination",
    question: "Why does deep OFFSET pagination slow down, and what replaces it?",
    sampleAnswer:
      "OFFSET scans and discards every preceding row on each page. Keyset (cursor) pagination using an indexed (created_at, id) tuple keeps lookups fast regardless of how deep the user scrolls.",
    feedbackSummary:
      "Accurate diagnosis and standard production alternative, including a deterministic tie-breaker column.",
    improve: "Briefly mention the UX trade-off when users expect arbitrary page jumps."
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
  const [showReview, setShowReview] = useState(false);
  const tts = useOptionalTts();

  const current = DEMO_PROMPTS[index] ?? DEMO_PROMPTS[0];
  const isLast = index === DEMO_PROMPTS.length - 1;
  const orbState: VoiceMarkState = tts.speaking ? "speaking" : showReview ? "idle" : "listening";

  const handleNext = () => {
    tts.stop();
    setShowReview(false);
    setIndex((prev) => (prev + 1) % DEMO_PROMPTS.length);
  };

  const toggleSpeak = () => {
    if (tts.speaking) tts.stop();
    else tts.speak(current.question);
  };

  return (
    <div className={cn(compact ? "summit-hero-preview" : "rounded-2xl bg-surface p-2", className)}>
      {/* Top status bar */}
      <div className="flex items-center justify-between gap-2 text-[13px] font-medium">
        <span className="inline-flex items-center gap-2 font-semibold tracking-[-0.01em] text-ink">
          <span className="demo-dot" aria-hidden="true" />
          Mock interview
        </span>
        <span className="text-[13px] text-subtle">
          Question {index + 1} of {DEMO_PROMPTS.length}
        </span>
      </div>

      {/* Stage */}
      <div className="flex min-h-[320px] flex-col justify-center py-4 text-center" aria-live="polite">
        {!showReview ? (
          <div className="summit-enter">
            <VoiceMark size={compact ? 150 : 162} state={orbState} showWaves />

            <div className="mt-1 inline-flex items-center justify-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em] text-accent-text">
              <span>Zara · AI Interviewer</span>
              {tts.supported ? (
                <button
                  type="button"
                  onClick={toggleSpeak}
                  aria-label={tts.speaking ? "Stop reading question" : "Listen to question"}
                  className="rounded-full p-1 text-accent-text transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {tts.speaking ? (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </div>

            <h2 className="mx-auto mt-3 max-w-[360px] text-[20px] font-semibold leading-[1.38] tracking-[-0.033em] text-ink sm:text-[22px]">
              {current.question}
            </h2>
          </div>
        ) : (
          <div className="summit-enter space-y-4 py-2 text-left text-[14.5px] leading-[1.58]">
            <div>
              <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold text-accent-text">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Sample answer
              </h3>
              <p className="text-muted">{current.sampleAnswer}</p>
            </div>
            <div>
              <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Example feedback
              </h3>
              <p className="text-muted">{current.feedbackSummary}</p>
              <p className="mt-2 text-[13px] text-subtle">
                <strong className="text-ink">Tip:</strong> {current.improve}
              </p>
            </div>
            <p className="text-[11px] text-subtle">
              Prepared example only — not a live personalized AI evaluation.
            </p>
          </div>
        )}
      </div>

      {/* Bottom action row */}
      <div className="flex items-center justify-between gap-2 border-t border-border-default pt-3">
        <button
          type="button"
          onClick={() => setShowReview((prev) => !prev)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] px-1 text-[14px] font-semibold tracking-[-0.01em] text-ink transition-colors hover:text-accent-text hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Lightbulb className="h-4 w-4" aria-hidden="true" />
          {showReview ? "Back to question" : "Sample answer"}
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-accent-soft px-3.5 text-[14px] font-semibold tracking-[-0.01em] text-accent-text transition-colors hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {isLast ? "Restart demo" : "Next question"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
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

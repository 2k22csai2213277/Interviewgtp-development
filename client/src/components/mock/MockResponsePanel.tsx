import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, RotateCcw, Send, Square, WifiOff } from "lucide-react";
import { Button } from "../ui/Button";
import type { MockStudioProps } from "./MockStudio";
import { DARK_STUDIO_BTN as STUDIO_BTN } from "./MockStudioHeader";
export function MockResponsePanel(props: MockStudioProps & { confirmEndOpen: boolean }) {
  const { confirmEndOpen } = props;
  const micUnavailable =
    !props.speech.supported || props.speech.errorCode === "denied" || props.speech.errorCode === "audio";

  const [fallback, setFallback] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const voiceOnly = props.voiceOnly && !fallback && !micUnavailable && props.speech.errorCode !== "unknown";
  const submit = useRef(props.onRespond);
  submit.current = props.onRespond;
  const canAutoSend =
    voiceOnly &&
    props.answer.trim().length > 0 &&
    !props.speaking &&
    !props.streaming &&
    !props.ending &&
    !props.speech.pendingSpeech &&
    !confirmEndOpen &&
    props.remainingSeconds > 0 &&
    !props.connectionError &&
    props.isOnline !== false;
  useEffect(() => {
    if (!voiceOnly && props.voiceOnly) setFallback(true);
  }, [voiceOnly, props.voiceOnly]);
  useEffect(() => {
    if (!canAutoSend) {
      setCountdown(0);
      return;
    }
    let left = 3;
    setCountdown(left);
    const timer = window.setInterval(() => {
      setCountdown(--left);
      if (!left) {
        window.clearInterval(timer);
        submit.current();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [canAutoSend, props.answer, props.activity]);
  return (
    <div className="space-y-3 border-t border-border-default bg-canvas p-4">
      {props.isOnline === false || props.connectionError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#C43443] dark:border-[#6E2D36] dark:bg-[#3C1B21]/80 dark:text-[#FF989B]"
        >
          <span className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            {props.isOnline === false
              ? "You are offline. Your draft stays in the box below until you reconnect."
              : props.connectionError}
          </span>
          {props.answer.trim() && props.isOnline !== false ? (
            <button type="button" onClick={props.onRespond} className={STUDIO_BTN}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {props.speech.error ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#A45808] dark:border-[#6B4817] dark:bg-[#3A280D]/80 dark:text-[#FFCC84]"
        >
          <span className="flex items-center gap-2">
            <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            {props.speech.error}
          </span>
          {props.speech.supported && props.speech.clearError ? (
            <button type="button" onClick={props.speech.clearError} className="underline hover:opacity-80">
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">
          {props.speaking
            ? "Zara is speaking. Your mic will start next."
            : voiceOnly
              ? countdown
                ? `Sending in ${countdown}s. Keep speaking to continue.`
                : props.speech.listening
                  ? "Listening for your answer..."
                  : "Voice only. Select Speak to resume."
              : micUnavailable
                ? "Type your response below (Ctrl+Enter to submit)."
                : "Use your microphone or type your response below (Ctrl+Enter to submit)."}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => {
              props.speech.start();
            }}
            disabled={
              props.speaking ||
              !props.speech.supported ||
              props.speech.listening ||
              props.streaming ||
              props.ending ||
              props.remainingSeconds <= 0
            }
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {props.speech.listening ? "Listening..." : "Speak"}
          </Button>
          <button
            type="button"
            onClick={props.speech.stop}
            disabled={!props.speech.listening}
            className={STUDIO_BTN}
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Stop
          </button>
          <button
            type="button"
            onClick={() => {
              props.speech.reset();
              props.onAnswerChange("");
            }}
            disabled={props.speech.listening || props.streaming || props.ending}
            className={STUDIO_BTN}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      {voiceOnly ? (
        <p role="status" className="max-h-32 overflow-auto text-sm text-ink">
          {props.answer}
        </p>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row">
          <textarea
            rows={3}
            aria-label="Your interview response"
            value={props.answer}
            onChange={(event) => props.onAnswerChange(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                if (
                  props.answer.trim() &&
                  !props.speaking &&
                  !props.streaming &&
                  !props.ending &&
                  props.remainingSeconds > 0
                ) {
                  void props.onRespond();
                }
              }
            }}
            disabled={props.speaking || props.remainingSeconds <= 0 || props.streaming || props.ending}
            placeholder={
              props.speech.supported && props.speech.errorCode !== "denied"
                ? "Type your answer here or click Speak to dictate..."
                : "Type your interview response here..."
            }
            className="flex-1 resize-y rounded-[12px] border border-border-default bg-surface p-3 text-sm leading-6 text-ink placeholder:text-subtle outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
          <Button
            type="button"
            variant="primary"
            className="min-h-[44px] sm:self-end"
            onClick={props.onRespond}
            loading={props.streaming}
            disabled={
              !props.answer.trim() ||
              props.speaking ||
              props.streaming ||
              props.ending ||
              props.remainingSeconds <= 0
            }
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Submit answer
          </Button>
        </div>
      )}
      {props.remainingSeconds <= 0 ? (
        <p className="text-xs font-medium text-[#A45808] dark:text-[#FFCC84]">
          Time is up. Click &ldquo;End &amp; Scorecard&rdquo; above to generate your hiring committee report.
        </p>
      ) : null}
    </div>
  );
}

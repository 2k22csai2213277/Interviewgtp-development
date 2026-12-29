import { useState, type RefObject } from "react";
import { Mic, MicOff, RotateCcw, Send, Square, WifiOff } from "lucide-react";
import { PageWrapper } from "../layout/PageWrapper";
import { DesktopRecommendedBanner } from "../layout/DesktopRecommendedBanner";
import { Button } from "../ui/Button";
import { MockEndConfirmModal, MockFocusPanel } from "./MockFocusPanel";
import { DARK_STUDIO_BTN, MockStudioHeader } from "./MockStudioHeader";
import type { IntegrityEvent } from "../../hooks/useMockFocusEvents";
import type { MockMessage } from "../../hooks/useMockInterviewSession";
import type { SpeechErrorCode } from "../../hooks/useSpeechRecognition";
import type { MockPhase, MockStrictness } from "../../types";

const DARK_BTN = DARK_STUDIO_BTN;

interface MockStudioProps {
  role: string;
  company: string;
  source: "topic" | "resume";
  topicFilter: string;
  strictness: MockStrictness;
  phase: MockPhase;
  remainingSeconds: number;
  muted: boolean;
  onToggleMute: () => void;
  onEnterFullscreen: () => void;
  ending: boolean;
  streaming: boolean;
  isOnline?: boolean;
  connectionError?: string | null;
  onEndSession: () => void;
  messages: MockMessage[];
  messagesEndRef: RefObject<HTMLDivElement>;
  answer: string;
  onAnswerChange: (v: string) => void;
  onRespond: () => void;
  speech: {
    supported: boolean;
    listening: boolean;
    error?: string | null;
    errorCode?: SpeechErrorCode | null;
    clearError?: () => void;
    start: () => void;
    stop: () => void;
    reset: () => void;
  };
  integrityEvents: IntegrityEvent[];
}

export const MockStudio = (props: MockStudioProps) => {
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  const micUnavailable =
    !props.speech.supported || props.speech.errorCode === "denied" || props.speech.errorCode === "audio";

  return (
    <PageWrapper className="fixed inset-0 z-[80] overflow-y-auto bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col px-4 py-4 lg:px-8">
        <DesktopRecommendedBanner feature="Mock Room" darkSurface />

        <MockStudioHeader
          role={props.role}
          company={props.company}
          source={props.source}
          topicFilter={props.topicFilter}
          strictness={props.strictness}
          phase={props.phase}
          remainingSeconds={props.remainingSeconds}
          muted={props.muted}
          ending={props.ending}
          streaming={props.streaming}
          speechSupported={props.speech.supported}
          speechListening={props.speech.listening}
          speechErrorCode={props.speech.errorCode}
          onToggleMute={props.onToggleMute}
          onEnterFullscreen={props.onEnterFullscreen}
          onEndClick={() => (props.remainingSeconds <= 0 ? props.onEndSession() : setConfirmEndOpen(true))}
        />

        <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_300px]">
          <div className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {props.messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-6 ${
                      message.role === "user"
                        ? "bg-blue-600 text-white"
                        : "border border-slate-800 bg-slate-950 text-slate-100"
                    }`}
                  >
                    <div
                      className={`mb-1 text-xs font-semibold ${message.role === "user" ? "text-blue-100" : "text-blue-300"}`}
                    >
                      {message.role === "user" ? "You" : "Zara"}
                    </div>
                    <div className="whitespace-pre-wrap">{message.content || "Zara is thinking..."}</div>
                  </div>
                </div>
              ))}
              <div ref={props.messagesEndRef} />
            </div>

            <div className="space-y-3 border-t border-slate-800 bg-slate-950/80 p-4">
              {props.isOnline === false || props.connectionError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-100"
                >
                  <span className="flex items-center gap-2">
                    <WifiOff className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                    {props.isOnline === false
                      ? "You are offline. Your draft stays in the box below until you reconnect."
                      : props.connectionError}
                  </span>
                  {props.answer.trim() && props.isOnline !== false ? (
                    <button type="button" onClick={props.onRespond} className={DARK_BTN}>
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : null}

              {props.speech.error ? (
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
                >
                  <span className="flex items-center gap-2">
                    <MicOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    {props.speech.error}
                  </span>
                  {props.speech.supported && props.speech.clearError ? (
                    <button
                      type="button"
                      onClick={props.speech.clearError}
                      className="underline hover:text-white"
                    >
                      Dismiss
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-300">
                  {micUnavailable
                    ? "Type your response below (Ctrl+Enter to submit)."
                    : "Use your microphone or type your response below (Ctrl+Enter to submit)."}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      props.onAnswerChange("");
                      props.speech.reset();
                      props.speech.start();
                    }}
                    disabled={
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
                    className={DARK_BTN}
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
                    className={DARK_BTN}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear
                  </button>
                </div>
              </div>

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
                        !props.speech.listening &&
                        !props.streaming &&
                        !props.ending &&
                        props.remainingSeconds > 0
                      ) {
                        void props.onRespond();
                      }
                    }
                  }}
                  disabled={props.remainingSeconds <= 0 || props.streaming || props.ending}
                  placeholder={
                    props.speech.supported && props.speech.errorCode !== "denied"
                      ? "Type your answer here or click Speak to dictate..."
                      : "Type your interview response here..."
                  }
                  className="flex-1 resize-y rounded-lg border border-slate-600 bg-slate-900 p-3 text-sm leading-6 text-white placeholder:text-slate-400 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/30"
                />
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px] sm:self-end"
                  onClick={props.onRespond}
                  loading={props.streaming}
                  disabled={
                    !props.answer.trim() ||
                    props.speech.listening ||
                    props.streaming ||
                    props.ending ||
                    props.remainingSeconds <= 0
                  }
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Submit answer
                </Button>
              </div>
              {props.remainingSeconds <= 0 ? (
                <p className="text-xs font-medium text-amber-200">
                  Time is up. Click &ldquo;End &amp; Scorecard&rdquo; above to generate your hiring committee
                  report.
                </p>
              ) : null}
            </div>
          </div>

          <MockFocusPanel events={props.integrityEvents} />
        </div>
      </div>

      <MockEndConfirmModal
        open={confirmEndOpen}
        ending={props.ending}
        onCancel={() => setConfirmEndOpen(false)}
        onConfirm={() => {
          setConfirmEndOpen(false);
          props.onEndSession();
        }}
      />
    </PageWrapper>
  );
};

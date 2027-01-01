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

const STUDIO_BTN = DARK_STUDIO_BTN;

interface MockStudioProps {
  role: string;
  company: string;
  source: "topic" | "resume";
  topicFilter: string;
  strictness: MockStrictness;
  phase: MockPhase;
  remainingSeconds: number;
  voiceName?: string;
  speaking?: boolean;
  muted: boolean;
  isFullscreen?: boolean;
  onToggleMute: () => void;
  onEnterFullscreen: () => void;
  onExitFullscreen?: () => void;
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
    <PageWrapper
      className="fixed inset-0 z-[80] overflow-y-auto bg-canvas text-ink"
      style={{
        backgroundImage: "radial-gradient(ellipse at 20% 0%, rgba(49, 88, 235, 0.1), transparent 60%)"
      }}
    >
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col px-4 py-4 lg:h-dvh lg:min-h-0 lg:px-8">
        <DesktopRecommendedBanner feature="Mock Room" />

        <MockStudioHeader
          role={props.role}
          company={props.company}
          source={props.source}
          topicFilter={props.topicFilter}
          strictness={props.strictness}
          phase={props.phase}
          remainingSeconds={props.remainingSeconds}
          voiceName={props.voiceName}
          speaking={props.speaking}
          muted={props.muted}
          ending={props.ending}
          streaming={props.streaming}
          isFullscreen={props.isFullscreen}
          speechSupported={props.speech.supported}
          speechListening={props.speech.listening}
          speechErrorCode={props.speech.errorCode}
          onToggleMute={props.onToggleMute}
          onEnterFullscreen={props.onEnterFullscreen}
          onExitFullscreen={props.onExitFullscreen}
          onEndClick={() => (props.remainingSeconds <= 0 ? props.onEndSession() : setConfirmEndOpen(true))}
        />

        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_300px]">
          <div className="flex min-h-0 flex-col overflow-hidden rounded-[18px] border border-border-default bg-surface shadow-elevated">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {props.messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-[16px] px-4 py-3 text-sm leading-6 ${
                      message.role === "user"
                        ? "bg-[#3158EB] text-white"
                        : "border border-border-default bg-canvas text-ink"
                    }`}
                  >
                    <div
                      className={`mb-1 text-xs font-semibold ${message.role === "user" ? "text-[#DCE5FE]" : "text-accent-text"}`}
                    >
                      {message.role === "user" ? "You" : "Zara"}
                    </div>
                    <div className="whitespace-pre-wrap">{message.content || "Zara is thinking..."}</div>
                  </div>
                </div>
              ))}
              <div ref={props.messagesEndRef} />
            </div>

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
                    <button
                      type="button"
                      onClick={props.speech.clearError}
                      className="underline hover:opacity-80"
                    >
                      Dismiss
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted">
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
                <p className="text-xs font-medium text-[#A45808] dark:text-[#FFCC84]">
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

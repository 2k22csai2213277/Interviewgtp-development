import { useState, type RefObject } from "react";
import { MockResponsePanel } from "./MockResponsePanel";
import { PageWrapper } from "../layout/PageWrapper";
import { DesktopRecommendedBanner } from "../layout/DesktopRecommendedBanner";

import { MockEndConfirmModal, MockFocusPanel } from "./MockFocusPanel";
import { MockStudioHeader } from "./MockStudioHeader";
import type { IntegrityEvent } from "../../hooks/useMockFocusEvents";
import type { MockMessage } from "../../hooks/useMockInterviewSession";
import type { SpeechErrorCode } from "../../hooks/useSpeechRecognition";
import type { MockPhase, MockStrictness } from "../../types";

export interface MockStudioProps {
  voiceOnly?: boolean;
  activity?: number;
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
    pendingSpeech?: boolean;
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

            <MockResponsePanel {...props} confirmEndOpen={confirmEndOpen} />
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

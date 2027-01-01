import { CheckCircle2, Maximize2, Mic, MicOff, Minimize2, Timer, Volume2, VolumeX } from "lucide-react";
import { Button } from "../ui/Button";
import { VoiceMark } from "../ui/VoiceMark";
import { formatTopic } from "../../lib/utils";
import type { SpeechErrorCode } from "../../hooks/useSpeechRecognition";
import type { MockPhase, MockStrictness } from "../../types";

const PHASE_ORDER: MockPhase[] = ["intro", "core_grilling", "pushback", "closing"];
const PHASE_LABELS: Record<MockPhase, string> = {
  intro: "Intro",
  core_grilling: "Core grilling",
  pushback: "Pushback",
  closing: "Closing"
};

export const DARK_STUDIO_BTN =
  "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[10px] border border-border-default bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2A3A57] dark:bg-[#1D2C48] dark:text-[#F5F8FF] dark:hover:border-[#495D82] dark:hover:bg-[#2A3A57]";

const formatCountdown = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
};

interface MockStudioHeaderProps {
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
  ending: boolean;
  streaming: boolean;
  isFullscreen?: boolean;
  speechSupported: boolean;
  speechListening: boolean;
  speechErrorCode?: SpeechErrorCode | null;
  onToggleMute: () => void;
  onEnterFullscreen: () => void;
  onExitFullscreen?: () => void;
  onEndClick: () => void;
}

export const MockStudioHeader = (props: MockStudioHeaderProps) => {
  const voiceBadge = !props.speechSupported
    ? {
        label: "Typing mode",
        tone: "border-amber-200 bg-amber-50 text-[#A45808] dark:border-[#6B4817] dark:bg-[#3A280D]/80 dark:text-[#FFCC84]",
        icon: MicOff
      }
    : props.speechErrorCode === "denied"
      ? {
          label: "Mic blocked · Type below",
          tone: "border-amber-200 bg-amber-50 text-[#A45808] dark:border-[#6B4817] dark:bg-[#3A280D]/80 dark:text-[#FFCC84]",
          icon: MicOff
        }
      : props.speechListening
        ? {
            label: "Listening…",
            tone: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#1B5744] dark:bg-[#0B2D24] dark:text-[#6DE2B3]",
            icon: Mic
          }
        : {
            label: "Voice or typing",
            tone: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#1B5744] dark:bg-[#0B2D24]/80 dark:text-[#6DE2B3]",
            icon: Mic
          };
  const VoiceIcon = voiceBadge.icon;
  const orbState =
    props.speaking || props.streaming ? "speaking" : props.speechListening ? "listening" : "idle";

  return (
    <div className="mb-4 rounded-[18px] border border-border-default bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <VoiceMark size={44} state={orbState} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink">Zara</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${voiceBadge.tone}`}
              >
                <VoiceIcon className="h-3 w-3" aria-hidden="true" />
                {voiceBadge.label}
              </span>
              {props.voiceName && <span className="text-xs text-muted">{props.voiceName}</span>}
            </div>
            <p className="text-xs text-muted">
              {props.role} · {props.company} ·{" "}
              {props.source === "resume" ? "Resume drill" : formatTopic(props.topicFilter)} ·{" "}
              <span className="capitalize">{props.strictness}</span>
            </p>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 rounded-[12px] border border-border-default bg-canvas p-1"
          aria-label="Interview stages"
        >
          {PHASE_ORDER.map((step, idx) => {
            const active = step === props.phase;
            const done = idx < PHASE_ORDER.indexOf(props.phase);
            return (
              <span
                key={step}
                aria-current={active ? "step" : undefined}
                className={`rounded-[8px] px-2.5 py-1 text-xs font-medium ${
                  active
                    ? "bg-[#3158EB] text-white"
                    : done
                      ? "bg-emerald-50 text-emerald-700 dark:bg-[#1D2C48] dark:text-[#6DE2B3]"
                      : "text-subtle"
                }`}
              >
                {PHASE_LABELS[step]}
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span
            className={`flex items-center gap-1.5 rounded-[10px] border px-3 py-2 font-mono ${
              props.remainingSeconds <= 120
                ? "border-red-200 bg-red-50 text-[#C43443] dark:border-[#6E2D36] dark:bg-[#3C1B21] dark:text-[#FF989B]"
                : "border-border-default bg-canvas text-ink"
            }`}
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCountdown(props.remainingSeconds)}
          </span>
          <button
            type="button"
            disabled={props.speaking}
            onClick={props.onToggleMute}
            className={DARK_STUDIO_BTN}
          >
            {props.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#A45808] dark:text-[#FFCC84]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {props.muted ? "Muted" : "Mute"}
          </button>
          <button
            type="button"
            onClick={
              props.isFullscreen && props.onExitFullscreen ? props.onExitFullscreen : props.onEnterFullscreen
            }
            className={DARK_STUDIO_BTN}
          >
            {props.isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {props.isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          </button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            loading={props.ending}
            onClick={props.onEndClick}
            disabled={props.streaming || props.ending}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {props.ending ? "Generating scorecard..." : "End & Scorecard"}
          </Button>
        </div>
      </div>
    </div>
  );
};

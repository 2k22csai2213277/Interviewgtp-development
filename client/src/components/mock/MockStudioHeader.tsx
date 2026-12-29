import { CheckCircle2, Maximize2, Mic, MicOff, Timer, Volume2, VolumeX } from "lucide-react";
import { Button } from "../ui/Button";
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
  "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 text-xs font-semibold text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-500";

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
  muted: boolean;
  ending: boolean;
  streaming: boolean;
  speechSupported: boolean;
  speechListening: boolean;
  speechErrorCode?: SpeechErrorCode | null;
  onToggleMute: () => void;
  onEnterFullscreen: () => void;
  onEndClick: () => void;
}

export const MockStudioHeader = (props: MockStudioHeaderProps) => {
  const voiceBadge = !props.speechSupported
    ? { label: "Typing mode", tone: "border-amber-500/40 bg-amber-500/10 text-amber-200", icon: MicOff }
    : props.speechErrorCode === "denied"
      ? {
          label: "Mic blocked · Type below",
          tone: "border-amber-500/40 bg-amber-500/10 text-amber-200",
          icon: MicOff
        }
      : props.speechListening
        ? { label: "Listening…", tone: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200", icon: Mic }
        : {
            label: "Voice or typing",
            tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
            icon: Mic
          };
  const VoiceIcon = voiceBadge.icon;

  return (
    <div className="mb-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-base font-bold text-white">
            Z
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-bold text-white">Zara</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${voiceBadge.tone}`}
              >
                <VoiceIcon className="h-3 w-3" aria-hidden="true" />
                {voiceBadge.label}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {props.role} · {props.company} ·{" "}
              {props.source === "resume" ? "Resume drill" : formatTopic(props.topicFilter)} ·{" "}
              <span className="capitalize">{props.strictness}</span>
            </p>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-1"
          aria-label="Interview stages"
        >
          {PHASE_ORDER.map((step, idx) => {
            const active = step === props.phase;
            const done = idx < PHASE_ORDER.indexOf(props.phase);
            return (
              <span
                key={step}
                aria-current={active ? "step" : undefined}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  active
                    ? "bg-blue-600 text-white"
                    : done
                      ? "bg-slate-800 text-emerald-300"
                      : "text-slate-400"
                }`}
              >
                {PHASE_LABELS[step]}
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 font-mono ${
              props.remainingSeconds <= 120
                ? "border-red-500/40 bg-red-500/10 text-red-200"
                : "border-slate-700 bg-slate-950 text-slate-100"
            }`}
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            {formatCountdown(props.remainingSeconds)}
          </span>
          <button type="button" onClick={props.onToggleMute} className={DARK_STUDIO_BTN}>
            {props.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {props.muted ? "Muted" : "Mute"}
          </button>
          <button type="button" onClick={props.onEnterFullscreen} className={DARK_STUDIO_BTN}>
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            Fullscreen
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

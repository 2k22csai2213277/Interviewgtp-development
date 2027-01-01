import { Volume2 } from "lucide-react";
import { voiceLabel, type VoiceStatus } from "../../lib/zaraVoice";

export function VoicePreview(props: {
  voiceStatus: VoiceStatus;
  speaking: boolean;
  onPreviewVoice: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span role="status">
          {props.voiceStatus === "ready"
            ? voiceLabel + " ready"
            : props.voiceStatus === "loading"
              ? "Preparing Luna voice..."
              : "Browser voice"}
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 font-semibold text-ink hover:bg-canvas disabled:opacity-50"
          disabled={props.voiceStatus === "loading"}
          onClick={props.onPreviewVoice}
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          {props.speaking ? "Stop preview" : "Test voice"}
        </button>
      </div>
      <a
        className="text-xs text-muted underline"
        href="/kitten/notices.txt"
        target="_blank"
        rel="noopener noreferrer"
      >
        Voice licenses
      </a>
    </>
  );
}

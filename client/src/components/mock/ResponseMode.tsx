import type { MockStrictness } from "../../types";
const STRICTNESS_OPTIONS: Array<{ value: MockStrictness; label: string; desc: string }> = [
  { value: "friendly", label: "Friendly", desc: "Supportive follow-ups without giving away answers" },
  { value: "standard", label: "Standard", desc: "Balanced technical probing and concrete metrics" },
  { value: "ruthless", label: "Ruthless", desc: "Bar-raiser rigor; challenges vague claims directly" }
];
export function Strictness(props: {
  strictness: MockStrictness;
  onStrictnessChange: (s: MockStrictness) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-ink">Strictness Calibration</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {STRICTNESS_OPTIONS.map((option) => {
          const selected = props.strictness === option.value;
          return (
            <button
              type="button"
              key={option.value}
              aria-pressed={selected}
              onClick={() => props.onStrictnessChange(option.value)}
              className={`min-h-[44px] rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                selected
                  ? "border-blue-600 bg-blue-50/80 dark:border-blue-500 dark:bg-blue-950/50"
                  : "border-border-default bg-surface hover:bg-surface-muted/60"
              }`}
            >
              <div className="text-sm font-semibold text-ink">{option.label}</div>
              <div className="mt-0.5 text-xs leading-4 text-muted">{option.desc}</div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ResponseMode(props: { voiceOnly: boolean; onMode: (voice: boolean) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-ink">How will you answer?</legend>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((voice) => (
          <label
            key={String(voice)}
            className={`flex cursor-pointer gap-2 rounded-xl border p-3 text-sm font-semibold text-ink ${props.voiceOnly === voice ? "border-blue-500 bg-blue-500/10" : "border-border-default"}`}
          >
            <input
              type="radio"
              name="responseMode"
              checked={props.voiceOnly === voice}
              onChange={() => props.onMode(voice)}
            />
            {voice ? "Voice only" : "Voice + text"}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">
        Your mic starts after Zara finishes.{" "}
        {props.voiceOnly
          ? "Answers send after 3 seconds of silence."
          : "Speak or type, edit your answer, then submit."}{" "}
        This choice stays fixed for the interview.
      </p>
    </fieldset>
  );
}

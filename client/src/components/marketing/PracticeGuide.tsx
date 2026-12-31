import { useState } from "react";
import { CheckCircle2, FileText, Mic, SlidersHorizontal } from "lucide-react";
import { VoiceMark } from "../ui/VoiceMark";
import { cn } from "../../lib/utils";

interface StepItem {
  number: string;
  title: string;
  description: string;
  tag: string;
  previewTitle: string;
  previewSubtitle: string;
  icon: typeof SlidersHorizontal;
}

const STEPS: StepItem[] = [
  {
    number: "01",
    title: "Choose your focus",
    description:
      "Pick a technical track from the annual question bank or upload your PDF resume. Dial in role, difficulty, duration, and interviewer strictness.",
    tag: "Setup",
    previewTitle: "Senior Backend · System Design",
    previewSubtitle: "Standard strictness · 30 min · Resume-grounded",
    icon: SlidersHorizontal
  },
  {
    number: "02",
    title: "Talk through your answer",
    description:
      "Type structured responses or answer out loud with real-time browser transcription as Zara advances through Intro, Core Grilling, Pushback, and Closing.",
    tag: "Mock Room",
    previewTitle: "Zara is listening…",
    previewSubtitle: "Phase 3 of 4 · Pushback & scale trade-offs",
    icon: Mic
  },
  {
    number: "03",
    title: "Review your feedback",
    description:
      "Finish with a structured 100-point rubric breakdown, Hire / Lean Hire / No Hire verdict, red-flag summary, and side-by-side Top 1% comparisons.",
    tag: "Scorecard",
    previewTitle: "Example Verdict: Hire (84 / 100)",
    previewSubtitle: "Correctness 34/40 · Depth 22/25 · Clarity 12/15",
    icon: CheckCircle2
  }
];

export const PracticeGuide = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeStep = STEPS[activeIndex] ?? STEPS[0];

  return (
    <section id="workflow" className="border-b border-border-default bg-surface py-20 sm:py-24">
      <div className="summit-container">
        <div className="max-w-2xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">
            How it works
          </p>
          <h2 className="summit-section-title mt-3">
            From first answer <span className="summit-section-italic">to feedback.</span>
          </h2>
          <p className="mt-4 text-base leading-7 text-muted">
            Built around how real engineering loops evaluate signal—structured probing, clear rubrics, and
            honest feedback after every session.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-8 lg:grid-cols-[0.95fr_1.05fr]">
          {/* Left: Interactive numbered steps */}
          <div className="flex flex-col justify-between divide-y divide-border-default border-y border-border-default">
            {STEPS.map((step, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={step.number}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={cn(
                    "group flex w-full items-start gap-5 px-4 py-6 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 sm:px-5",
                    selected ? "bg-blue-50/80 dark:bg-blue-900/50" : "hover:bg-surface-muted/60"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 font-mono text-sm font-semibold transition-colors",
                      selected ? "text-accent-text" : "text-subtle group-hover:text-ink"
                    )}
                  >
                    {step.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">{step.title}</h3>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                          selected ? "bg-blue-600 text-white" : "bg-surface-muted text-muted"
                        )}
                      >
                        {step.tag}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-muted">{step.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Mountain atmospheric panel with dynamic preview */}
          <div className="summit-mountain-panel flex min-h-[340px] items-center justify-center p-6 sm:p-10">
            <img src="/summit.webp" alt="" className="summit-panel-bg" loading="lazy" aria-hidden="true" />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-50/90 via-slate-50/30 to-slate-50/70 dark:from-slate-950/90 dark:via-slate-950/60 dark:to-slate-950/80"
              aria-hidden="true"
            />

            <div className="summit-enter relative z-10 w-full max-w-md rounded-2xl border border-border-default bg-white/95 p-6 shadow-elevated backdrop-blur-md dark:bg-slate-900/95">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-accent-text">
                  STEP {activeStep.number} · {activeStep.tag.toUpperCase()}
                </span>
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-muted">
                  Example preview
                </span>
              </div>

              {activeIndex === 0 ? (
                <div className="mt-5 space-y-3">
                  <div className="flex items-center gap-3 rounded-xl border border-border-default bg-surface-muted/70 p-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                      <FileText className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{activeStep.previewTitle}</p>
                      <p className="truncate text-xs text-muted">{activeStep.previewSubtitle}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    {["Friendly", "Standard", "Ruthless"].map((mode) => (
                      <div
                        key={mode}
                        className={cn(
                          "rounded-lg border px-2 py-2 font-medium",
                          mode === "Standard"
                            ? "border-blue-600 bg-accent-soft text-accent-text"
                            : "border-border-default bg-surface text-muted"
                        )}
                      >
                        {mode}
                      </div>
                    ))}
                  </div>
                </div>
              ) : activeIndex === 1 ? (
                <div className="mt-5 flex flex-col items-center text-center">
                  <VoiceMark size={116} state="listening" />
                  <p className="mt-3 text-sm font-semibold text-ink">{activeStep.previewTitle}</p>
                  <p className="mt-1 text-xs text-muted">{activeStep.previewSubtitle}</p>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{activeStep.previewTitle}</p>
                      <p className="mt-0.5 text-xs text-muted">{activeStep.previewSubtitle}</p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      84%
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {[
                      ["Correctness", 85],
                      ["Technical depth", 88],
                      ["Communication", 80]
                    ].map(([label, pct]) => (
                      <div key={String(label)}>
                        <div className="mb-1 flex justify-between text-xs text-muted">
                          <span>{label}</span>
                          <span className="font-mono font-medium text-ink">{pct}%</span>
                        </div>
                        <div className="summit-progress-track h-2">
                          <div
                            className="summit-progress-bar h-full bg-blue-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

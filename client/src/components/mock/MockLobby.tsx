import { Bot, FileText, Upload } from "lucide-react";
import { PageContainer } from "../layout/PageContainer";
import { PageWrapper } from "../layout/PageWrapper";
import { Button } from "../ui/Button";
import { Card, CardContent } from "../ui/Card";
import { Input } from "../ui/Input";
import { VoiceMark } from "../ui/VoiceMark";
import type { Resume } from "../../services/resumes";
import type { MockStrictness } from "../../types";

const STRICTNESS_OPTIONS: Array<{ value: MockStrictness; label: string; desc: string }> = [
  { value: "friendly", label: "Friendly", desc: "Supportive follow-ups without giving away answers" },
  { value: "standard", label: "Standard", desc: "Balanced technical probing and concrete metrics" },
  { value: "ruthless", label: "Ruthless", desc: "Bar-raiser rigor; challenges vague claims directly" }
];

const STAGES: Array<[string, string]> = [
  ["1. Intro", "Opening question matched to your role or resume"],
  ["2. Core grilling", "Depth on architecture, metrics, and ownership"],
  ["3. Pushback", "Scale limits, edge cases, and trade-offs"],
  ["4. Closing", "Hindsight redesign and production readiness"]
];

const SELECT_CLASS =
  "h-10 w-full rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20";

interface MockLobbyProps {
  startError: string | null;
  restoring?: boolean;
  role: string;
  onRoleChange: (v: string) => void;
  company: string;
  onCompanyChange: (v: string) => void;
  strictness: MockStrictness;
  onStrictnessChange: (v: MockStrictness) => void;
  source: "topic" | "resume";
  onSourceChange: (v: "topic" | "resume") => void;
  topicFilter: string;
  onTopicFilterChange: (v: string) => void;
  topics: Array<{ label: string; value: string }>;
  resumeId: string;
  onResumeIdChange: (v: string) => void;
  resumes: Resume[];
  resumeAiConsent: boolean;
  onResumeAiConsentChange: (v: boolean) => void;
  onUploadResume: (file: File) => void;
  uploadingResume: boolean;
  difficulty: string;
  onDifficultyChange: (v: string) => void;
  duration: number;
  onDurationChange: (v: number) => void;
  onStart: () => void;
}

export const MockLobby = (props: MockLobbyProps) => (
  <PageWrapper className="bg-canvas text-ink">
    <PageContainer className="max-w-6xl py-6 sm:py-8">
      <div className="grid gap-8 lg:grid-cols-[1.02fr_0.98fr] lg:items-start">
        {/* Form first on mobile, right column on desktop */}
        <Card className="order-1 border-border-default bg-surface lg:order-2">
          <CardContent className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Configure Interview</h2>
              <p className="mt-1 text-sm text-muted">
                You can answer by typing or with your microphone inside the studio.
              </p>
            </div>

            {props.startError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                {props.startError}
              </div>
            ) : null}

            <Input
              label="Target role"
              value={props.role}
              onChange={(event) => props.onRoleChange(event.target.value)}
            />
            <Input
              label="Company style"
              value={props.company}
              onChange={(event) => props.onCompanyChange(event.target.value)}
            />

            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-surface-muted p-1 text-sm font-medium">
              <button
                type="button"
                className={`min-h-[38px] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  props.source === "topic" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
                }`}
                onClick={() => props.onSourceChange("topic")}
              >
                Topic track
              </button>
              <button
                type="button"
                className={`min-h-[38px] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  props.source === "resume" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
                }`}
                onClick={() => props.onSourceChange("resume")}
              >
                Resume drill
              </button>
            </div>

            {props.source === "topic" ? (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-ink">Topic</span>
                <select
                  className={SELECT_CLASS}
                  value={props.topicFilter}
                  onChange={(event) => props.onTopicFilterChange(event.target.value)}
                >
                  {props.topics.map((topic) => (
                    <option key={topic.value} value={topic.value}>
                      {topic.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-ink">Uploaded resume</span>
                  <select
                    className={SELECT_CLASS}
                    value={props.resumeId}
                    onChange={(event) => props.onResumeIdChange(event.target.value)}
                  >
                    <option value="">Select uploaded resume</option>
                    {props.resumes.map((resume) => (
                      <option key={resume.id} value={resume.id}>
                        {resume.file_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-start gap-2.5 rounded-lg border border-border-default bg-surface-muted/50 p-2.5 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={props.resumeAiConsent}
                    onChange={(event) => props.onResumeAiConsentChange(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border-default accent-blue-600"
                  />
                  <span>
                    I consent to sending extracted text from my resume to third-party AI providers (Gemini /
                    OpenAI) for tailored interview questions.
                  </span>
                </label>
                <label
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm font-medium ${
                    props.resumeAiConsent
                      ? "cursor-pointer border-border-default bg-surface-muted/40 text-ink hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400"
                      : "cursor-not-allowed border-border-default bg-surface-muted text-muted opacity-70"
                  }`}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Upload resume PDF
                  <input
                    className="hidden"
                    type="file"
                    accept="application/pdf"
                    disabled={!props.resumeAiConsent}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file && props.resumeAiConsent) props.onUploadResume(file);
                    }}
                  />
                </label>
              </div>
            )}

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

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-ink">Difficulty</span>
                <select
                  className={SELECT_CLASS}
                  value={props.difficulty}
                  onChange={(event) => props.onDifficultyChange(event.target.value)}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-ink">Duration</span>
                <select
                  className={SELECT_CLASS}
                  value={props.duration}
                  onChange={(event) => props.onDurationChange(Number(event.target.value))}
                >
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                </select>
              </label>
            </div>

            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full"
              onClick={props.onStart}
              loading={props.uploadingResume || props.restoring}
              disabled={props.source === "resume" && !props.resumeId}
            >
              {props.source === "resume" ? (
                <FileText className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Bot className="h-4 w-4" aria-hidden="true" />
              )}
              Start mock interview
            </Button>
          </CardContent>
        </Card>

        {/* Explanation second on mobile, left column on desktop */}
        <div className="order-2 space-y-5 lg:order-1">
          <div className="summit-mock-banner p-6 shadow-card">
            <img src="/summit.webp" alt="" className="summit-mock-banner-bg" aria-hidden="true" />
            <div className="summit-mock-banner-scrim" aria-hidden="true" />
            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-text">
                  <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  Interviewer: Zara · 4-Stage Interview Loop
                </div>
                <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                  Mock Room
                </h1>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Timed interview with structured follow-ups and a Hire / Lean Hire / No Hire scorecard.
                </p>
              </div>
              <div className="hidden shrink-0 sm:block">
                <VoiceMark size={88} state="idle" showWaves={false} />
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">How the 4 stages work</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {STAGES.map(([title, desc]) => (
                <div key={title} className="summit-card p-3.5">
                  <div className="text-sm font-semibold text-ink">{title}</div>
                  <div className="mt-1 text-xs leading-5 text-muted">{desc}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  </PageWrapper>
);

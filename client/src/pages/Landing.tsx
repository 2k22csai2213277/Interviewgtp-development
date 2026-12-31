import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Code2,
  FileCheck2,
  ShieldCheck
} from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { InterviewDemo, InterviewDemoModal } from "../components/marketing/InterviewDemo";
import { PracticeGuide } from "../components/marketing/PracticeGuide";
import { buttonStyles } from "../components/ui/Button";
import { useAuth } from "../hooks/useAuth";
import { cn } from "../lib/utils";

const FEATURES = [
  {
    icon: Bot,
    title: "3-Layer Adaptive Mock Room",
    description:
      "Moves through Intro, Core Grilling, Pushback, and Closing phases with Friendly, Standard, or Ruthless strictness."
  },
  {
    icon: FileCheck2,
    title: "Hiring Committee Scorecards",
    description:
      "End every mock session with a Hire / Lean Hire / No Hire verdict, red-flag breakdown, and Top 1% comparisons."
  },
  {
    icon: BookOpen,
    title: "Annual Original Question Bank",
    description:
      "Curated scenario-driven problems across DSA, System Design, Frontend, Databases, and Behavioral rounds."
  },
  {
    icon: Code2,
    title:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Practice, Code & Voice Modes"
        : "Practice & Voice Modes",
    description:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Write structured responses, code in Monaco Editor, or practice spoken answers with live browser transcription."
        : "Write structured engineering responses or practice spoken answers with real-time browser transcription."
  },
  {
    icon: BarChart3,
    title: "Skill & Streak Analytics",
    description:
      "Track real evaluation scores, topic mastery bars, activity heatmaps, and spaced-repetition review intervals."
  },
  {
    icon: ShieldCheck,
    title: "Focus Tracking & Reports",
    description:
      "Fullscreen mock sessions with informational focus tracking, downloadable PDF transcripts, and saved scorecards."
  }
];

const COMPANY_STYLES = ["Google", "Amazon", "Microsoft", "Meta", "Stripe", "Netflix"];

const FAQS = [
  {
    q: "How does InterviewGPT evaluate my answers?",
    a: "Every submitted answer is graded against a transparent 100-point rubric covering correctness, technical depth, concrete examples, and communication clarity. Mock sessions end with a structured committee scorecard."
  },
  {
    q: "Do I need a credit card to start practicing?",
    a: "No. The Free plan gives you 5 AI evaluations per day, 1 mock interview per month, and full access to skill and streak analytics with no card required."
  },
  {
    q: "How is my uploaded resume handled?",
    a: "Resume uploads require explicit consent before text is extracted and sent to AI providers (Gemini / OpenAI) solely to generate tailored questions and feedback. You can delete uploaded resumes anytime."
  },
  {
    q: "Can I practice by speaking instead of typing?",
    a: "Yes. Both Voice Practice and the Mock Room support browser-based speech recognition so you can rehearse aloud and edit your transcript before submitting."
  }
];

export default function Landing() {
  const { isAuthenticated } = useAuth();
  const [annual, setAnnual] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <PageWrapper className="bg-canvas text-ink">
      {/* B. Hero Section */}
      <section className="summit-hero border-b border-border-default">
        <img
          src="/summit.webp"
          alt=""
          className="summit-hero-bg"
          loading="eager"
          decoding="async"
          aria-hidden="true"
        />
        <div className="summit-hero-scrim" aria-hidden="true" />

        <div className="summit-container summit-hero-grid">
          <div className="summit-enter max-w-[600px] lg:max-w-none">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/90 px-3.5 py-1.5 text-[12px] font-semibold tracking-[0.01em] text-accent-text shadow-xs backdrop-blur-sm dark:border-blue-800/70 dark:bg-slate-900/90">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-hidden="true" />
              AI interview coach
            </div>

            <h1 className="summit-hero-title mt-6">
              Ace your next
              <span className="summit-hero-italic">interview.</span>
            </h1>

            <p className="summit-hero-desc mt-6 max-w-[520px] max-[960px]:mx-auto">
              Practice resume-grounded questions and timed mock interviews with Zara. Defend your decisions
              under realistic follow-ups and leave with a clear 100-point rubric scorecard.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3 max-[960px]:justify-center">
              <Link
                to={isAuthenticated ? "/dashboard" : "/signup"}
                className={buttonStyles({
                  variant: "primary",
                  size: "lg",
                  className: "min-h-[48px] rounded-full px-6 text-[15px] shadow-card"
                })}
              >
                {isAuthenticated ? "Go to dashboard" : "Start practicing free"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setDemoOpen(true)}
                className={buttonStyles({
                  variant: "outline",
                  size: "lg",
                  className:
                    "min-h-[48px] rounded-full bg-white/90 px-6 text-[15px] backdrop-blur-sm dark:bg-slate-900/90"
                })}
              >
                Try a demo
              </button>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] font-medium text-muted max-[960px]:justify-center">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                No credit card required
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />5 free
                evaluations daily
              </span>
            </div>
          </div>

          <div className="w-full">
            <InterviewDemo />
          </div>
        </div>
      </section>

      {/* C. Company Practice Strip */}
      <section className="border-b border-border-default bg-surface py-10">
        <div className="summit-container">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
            Practice question styles inspired by leading engineering loops
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-4 sm:gap-x-14">
            {COMPANY_STYLES.map((company) => (
              <span
                key={company}
                className="font-display text-lg font-semibold tracking-tight text-subtle/80 select-none sm:text-xl"
              >
                {company}
              </span>
            ))}
          </div>
          <p className="mt-4 text-center text-[11px] text-subtle">
            Independent practice categories only — not affiliated with or endorsed by these companies.
          </p>
        </div>
      </section>

      {/* D. How It Works */}
      <PracticeGuide />

      {/* E. Features Section */}
      <section id="features" className="border-b border-border-default bg-canvas py-20 sm:py-24">
        <div className="summit-container">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">
              Capabilities
            </p>
            <h2 className="summit-section-title mt-3">
              Technical interview practice <span className="summit-section-italic">and beyond.</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-muted">
              Every practice round, mock interview, and voice transcript feeds into your unified skill
              analytics so progress stays grounded in real evaluations.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="summit-card summit-card-hover p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 font-display text-[17px] font-semibold text-ink">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{item.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* F. Pricing Preview */}
      <section className="border-b border-border-default bg-surface py-20 sm:py-24">
        <div className="summit-container grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">Pricing</p>
            <h2 className="summit-section-title mt-3">
              Start free. <span className="summit-section-italic">Go further.</span>
            </h2>
            <p className="mt-4 max-w-md text-base leading-7 text-muted">
              Build a daily habit on the Free tier. Upgrade to Pro when you are actively interviewing and need
              higher mock-room limits.
            </p>

            <div className="mt-7 inline-flex rounded-full border border-border-default bg-surface-muted p-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => setAnnual(false)}
                className={cn(
                  "min-h-[38px] rounded-full px-4 transition-colors",
                  !annual ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
                )}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnual(true)}
                className={cn(
                  "min-h-[38px] rounded-full px-4 transition-colors",
                  annual ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink"
                )}
              >
                Annual <span className="text-accent-text">· Save ₹998</span>
              </button>
            </div>
          </div>

          <div className="summit-card p-6 sm:p-8 shadow-elevated">
            <div className="divide-y divide-border-default">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-ink">Free</h3>
                  <p className="text-sm text-muted">5 evaluations/day · 1 mock interview/month</p>
                </div>
                <span className="font-display text-2xl font-bold text-ink">₹0</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-semibold text-ink">
                      {annual ? "Pro Annual" : "Pro"}
                    </h3>
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-text">
                      Most popular
                    </span>
                  </div>
                  <p className="text-sm text-muted">
                    200 evaluations/day · 50 mock interviews/month · Company packs
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="font-display text-2xl font-bold text-ink">
                    {annual ? "₹4,990/yr" : "₹499/mo"}
                  </span>
                  {annual ? (
                    <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      2 months free
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-ink">Annual</h3>
                  <p className="text-sm text-muted">All Pro features with ₹998 annual savings</p>
                </div>
                <span className="font-display text-xl font-semibold text-muted">₹4,990/yr</span>
              </div>
            </div>

            <Link
              to="/pricing"
              className="mt-7 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-secondary px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:text-[#0B1428]"
            >
              Compare plans
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <p className="mt-3 text-center text-xs text-subtle">
              Prices in INR (₹). Applicable taxes calculated at Stripe checkout.
            </p>
          </div>
        </div>
      </section>

      {/* G. FAQ Section */}
      <section className="border-b border-border-default bg-canvas py-20 sm:py-24">
        <div className="summit-container max-w-3xl">
          <div className="text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">FAQ</p>
            <h2 className="summit-section-title mt-3">
              Before you <span className="summit-section-italic">start.</span>
            </h2>
          </div>

          <div className="mt-10 divide-y divide-border-default rounded-2xl border border-border-default bg-surface shadow-card">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-surface-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
                  >
                    <span className="font-display text-[15px] font-semibold text-ink sm:text-base">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-subtle transition-transform duration-200",
                        isOpen && "rotate-180 text-accent-text"
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen ? <div className="px-6 pb-5 text-sm leading-6 text-muted">{item.a}</div> : null}
                </div>
              );
            })}
          </div>

          <p className="mt-6 text-center text-sm text-muted">
            More questions?{" "}
            <Link to="/faq" className="font-semibold text-accent-text hover:underline">
              Visit the full FAQ →
            </Link>
          </p>
        </div>
      </section>

      {/* H. Final CTA Section */}
      <section className="relative overflow-hidden border-b border-border-default bg-canvas py-24 sm:py-28">
        <img
          src="/summit.webp"
          alt=""
          className="summit-hero-bg opacity-65 dark:opacity-25"
          loading="lazy"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-50/90 via-slate-50/70 to-slate-50/95 dark:from-slate-950/90 dark:via-slate-950/75 dark:to-slate-950/95"
          aria-hidden="true"
        />
        <div className="summit-container relative z-10 max-w-2xl text-center">
          <h2 className="summit-section-title">
            Ready for your <span className="summit-section-italic">first question?</span>
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-base leading-7 text-muted">
            Start practicing in under a minute with daily rubric-graded evaluations and timed mock loops.
          </p>
          <div className="mt-8 flex justify-center">
            <Link
              to={isAuthenticated ? "/dashboard" : "/signup"}
              className={buttonStyles({
                variant: "primary",
                size: "lg",
                className: "min-h-[48px] rounded-full px-7 text-[15px] shadow-elevated"
              })}
            >
              {isAuthenticated ? "Open your dashboard" : "Start practicing free"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* I. Footer */}
      <PublicFooter />

      <InterviewDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </PageWrapper>
  );
}

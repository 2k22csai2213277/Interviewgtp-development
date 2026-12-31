import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  AudioLines,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Code2,
  FileCheck2,
  PlayCircle,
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
    title: "AI mock interviews",
    description:
      "Choose your role and interview style. Zara asks follow-up questions about the decisions behind your answers."
  },
  {
    icon: FileCheck2,
    title: "Resume practice",
    description:
      "Upload a PDF, review the skills found, and practice explaining projects from your own experience."
  },
  {
    icon: BookOpen,
    title: "Question bank",
    description: "Filter by difficulty, topic, or company style. Work on a single question or a focused set."
  },
  {
    icon: Code2,
    title:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Practice, Code & Voice Modes"
        : "Practice & Voice Modes",
    description:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Write structured responses, code in Monaco Editor, or rehearse aloud and refine your transcript."
        : "Explain your approach in writing or rehearse it aloud and refine the transcript before submitting."
  },
  {
    icon: ShieldCheck,
    title: "Interview scorecards",
    description:
      "Read feedback on your reasoning, revisit your answers, and download a report for your next session."
  },
  {
    icon: BarChart3,
    title: "Skill tracking",
    description:
      "See which topics need another attempt. Review your score history and practice skills that are due."
  }
];

const FAQS = [
  {
    q: "What can I practice for free?",
    a: "The Free plan gives you 5 AI answer evaluations per day, 1 mock interview per month, 1 uploaded resume, and full skill and streak analytics with no credit card required."
  },
  {
    q: "Can I use my own resume?",
    a: "Yes. After giving explicit AI processing consent, upload a PDF resume so questions and follow-up probing are grounded in your actual projects."
  },
  {
    q: "Do I need a microphone?",
    a: "No. Every practice round and mock interview works by typing. Microphone transcription is optional in Voice Practice and the Mock Room."
  },
  {
    q: "What does the feedback cover?",
    a: "Evaluations score correctness, technical depth, concrete examples, and clarity on a 100-point rubric—plus structured Hire / Lean Hire / No Hire verdicts on mock sessions."
  }
];

export default function Landing() {
  const { isAuthenticated } = useAuth();
  const [annual, setAnnual] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <PageWrapper className="bg-surface text-ink">
      {/* B. Hero Section */}
      <section className="summit-hero border-b border-border-default">
        <div className="summit-container summit-hero-grid">
          <div className="summit-enter max-w-[600px] lg:max-w-none">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#3158eb27] bg-accent-soft px-3.5 py-1.5 text-[14px] font-semibold leading-[1.3] text-accent-text">
              <AudioLines className="h-4 w-4" aria-hidden="true" />
              AI interview coach
            </div>

            <h1 className="summit-hero-title mt-5">
              Ace your next
              <span className="summit-hero-italic">interview.</span>
            </h1>

            <p className="summit-hero-desc mt-5 max-w-[26em] max-[960px]:mx-auto">
              Practice technical and behavioral interviews with AI, get personalized feedback, and walk in
              with confidence.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5 max-[960px]:justify-center">
              <Link
                to={isAuthenticated ? "/dashboard" : "/signup"}
                className={buttonStyles({
                  variant: "primary",
                  size: "lg",
                  className: "min-h-[54px] rounded-[14px] px-6 text-[15.5px] shadow-card"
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
                    "min-h-[54px] rounded-[14px] border-border-strong bg-white/80 px-6 text-[15.5px] backdrop-blur-sm hover:border-blue-600 hover:bg-white dark:bg-slate-900/80 dark:hover:bg-slate-900"
                })}
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                Try a demo
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-muted max-[960px]:justify-center">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 stroke-[2.5] text-accent-text" aria-hidden="true" />
                No credit card required
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 stroke-[2.5] text-accent-text" aria-hidden="true" />5 free
                evaluations daily
              </span>
            </div>
          </div>

          <div className="w-full">
            <InterviewDemo />
          </div>
        </div>
      </section>

      {/* C. Company Practice Strip (Exact monochrome wordmarks) */}
      <section className="border-b border-border-default bg-surface py-10">
        <div className="summit-container text-center">
          <h2 className="text-[14px] font-medium tracking-normal text-subtle">
            Practice with company-specific question packs
          </h2>
          <div className="mx-auto mt-6 grid max-w-[1010px] grid-cols-3 items-center justify-items-center gap-x-6 gap-y-5 md:flex md:justify-between">
            <Link to="/company-packs" aria-label="Google practice pack" className="hover:text-accent-text">
              <span className="company-word word-google hover:text-accent-text">Google</span>
            </Link>
            <Link to="/company-packs" aria-label="Amazon practice pack" className="hover:text-accent-text">
              <span className="company-word word-amazon hover:text-accent-text">
                Amazon
                <svg viewBox="0 0 74 12" aria-hidden="true">
                  <path fill="currentColor" d="M2 0Q29 13 61 2Q33 22 2 0m54 1q6-2 10 0-1 5-5 7l2-6z" />
                </svg>
              </span>
            </Link>
            <Link to="/company-packs" aria-label="Microsoft practice pack" className="hover:text-accent-text">
              <span className="company-word word-microsoft hover:text-accent-text">
                <svg viewBox="0 0 22 22" aria-hidden="true">
                  <path fill="currentColor" d="M0 0h10v10H0zm12 0h10v10H12zM0 12h10v10H0zm12 0h10v10H12z" />
                </svg>
                Microsoft
              </span>
            </Link>
            <Link to="/company-packs" aria-label="Meta practice pack" className="hover:text-accent-text">
              <span className="company-word word-meta hover:text-accent-text">
                <svg viewBox="0 0 36 24" aria-hidden="true">
                  <path
                    d="M18 11C13 3 11 2.5 9 3 5 3 1.8 12 2 17c.2 5 6 6 9 2L23 5c5-7 11 5 11 12 0 5-6 6-9 2z"
                    stroke="currentColor"
                    strokeWidth="3.4"
                    fill="none"
                    strokeLinejoin="round"
                  />
                </svg>
                Meta
              </span>
            </Link>
            <Link to="/company-packs" aria-label="Stripe practice pack" className="hover:text-accent-text">
              <span className="company-word word-stripe hover:text-accent-text">Stripe</span>
            </Link>
            <Link to="/company-packs" aria-label="Netflix practice pack" className="hover:text-accent-text">
              <span className="company-word word-netflix hover:text-accent-text">Netflix</span>
            </Link>
          </div>
          <p className="mt-5 text-[11px] text-subtle">
            Independent practice categories only — not affiliated with or endorsed by these companies.
          </p>
        </div>
      </section>

      {/* D. How It Works */}
      <PracticeGuide />

      {/* E. Features Section */}
      <section id="features" className="border-b border-border-default bg-canvas py-20 sm:py-24">
        <div className="summit-container">
          <div className="max-w-3xl">
            <p className="text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">Features</p>
            <h2 className="summit-section-title mt-3">
              Technical interview practice <span className="summit-section-italic">and beyond.</span>
            </h2>
          </div>

          <div className="mt-11 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  to="/features"
                  className="summit-card summit-card-hover group block p-7"
                >
                  <span className="inline-grid h-12 w-12 place-items-center rounded-[14px] bg-accent-soft text-accent-text">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-6 flex items-center justify-between gap-2 font-display text-[20px] font-semibold text-ink">
                    <span>{item.title}</span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text"
                      aria-hidden="true"
                    />
                  </h3>
                  <p className="mt-2.5 text-[15px] leading-[1.65] text-muted">{item.description}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* F. Pricing Preview */}
      <section className="border-b border-border-default bg-surface py-20 sm:py-24">
        <div className="summit-container grid items-center gap-12 lg:grid-cols-[1fr_1fr]">
          <div>
            <p className="text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">Pricing</p>
            <h2 className="summit-section-title mt-3">
              Start free. <span className="summit-section-italic">Go further.</span>
            </h2>
            <p className="mt-4 max-w-md text-[17px] leading-[1.7] text-muted">
              Get five answer evaluations a day and one mock interview a month on Free. Upgrade when you need
              more practice.
            </p>

            <div className="mt-7 inline-flex rounded-[12px] bg-surface-muted p-1">
              <button
                type="button"
                aria-pressed={!annual}
                onClick={() => setAnnual(false)}
                className={cn(
                  "min-h-[40px] rounded-[9px] px-4 text-[14px] font-semibold transition-colors",
                  !annual ? "bg-surface text-accent-text shadow-card" : "text-muted hover:text-ink"
                )}
              >
                Monthly
              </button>
              <button
                type="button"
                aria-pressed={annual}
                onClick={() => setAnnual(true)}
                className={cn(
                  "min-h-[40px] rounded-[9px] px-4 text-[14px] font-semibold transition-colors",
                  annual ? "bg-surface text-accent-text shadow-card" : "text-muted hover:text-ink"
                )}
              >
                Annual · 2 months free
              </button>
            </div>
          </div>

          <div className="rounded-[22px] border border-border-default bg-surface p-6 shadow-elevated sm:p-8">
            <div className="flex items-center justify-between py-4 text-[18px]">
              <span className="font-medium text-ink">Free</span>
              <span className="font-semibold text-ink">₹0</span>
            </div>
            <div className="flex items-center justify-between border-t border-border-default py-4 text-[18px] text-accent-text">
              <span className="font-semibold">{annual ? "Annual" : "Pro"}</span>
              <span className="font-semibold">{annual ? "₹4,990 / year" : "₹499 / month"}</span>
            </div>
            <Link
              to="/pricing"
              className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-secondary px-6 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:text-[#0B1428]"
            >
              Compare plans
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* G. FAQ Section */}
      <section className="border-b border-border-default bg-surface py-20 sm:py-24">
        <div className="summit-container grid items-start gap-12 lg:grid-cols-[1fr_1fr]">
          <div>
            <p className="text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">FAQ</p>
            <h2 className="summit-section-title mt-3">
              Before you <span className="summit-section-italic">start.</span>
            </h2>
          </div>

          <div>
            <div className="divide-y divide-border-default border-b border-border-default">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left text-[18px] font-semibold tracking-[-0.025em] text-ink transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-subtle transition-transform duration-200",
                          isOpen && "rotate-180 text-accent-text"
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen ? <p className="pb-5 text-[16px] leading-[1.7] text-muted">{item.a}</p> : null}
                  </div>
                );
              })}
            </div>
            <Link
              to="/faq"
              className="mt-6 inline-block text-[15px] font-semibold text-accent-text hover:underline"
            >
              See all questions →
            </Link>
          </div>
        </div>
      </section>

      {/* H. Final CTA Section */}
      <section className="summit-hero border-b border-border-default py-24 text-center sm:py-32">
        <div className="summit-hero-scrim" aria-hidden="true" />
        <div className="summit-container relative z-10 max-w-2xl">
          <h2 className="summit-section-title">
            Ready for your <span className="summit-section-italic">first question?</span>
          </h2>
          <div className="mt-8 flex justify-center">
            <Link
              to={isAuthenticated ? "/dashboard" : "/signup"}
              className={buttonStyles({
                variant: "primary",
                size: "lg",
                className: "min-h-[52px] rounded-[14px] px-7 text-[15.5px] shadow-elevated"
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

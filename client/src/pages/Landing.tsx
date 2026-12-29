import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  Code2,
  FileCheck2,
  ShieldCheck,
  Terminal
} from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { buttonStyles } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { useAuth } from "../hooks/useAuth";

const capabilities = [
  {
    icon: Bot,
    title: "3-Layer Adaptive Mock Room",
    description:
      "Moves through Intro, Core Grilling, Pushback, and Closing phases with selectable Friendly, Standard, or Ruthless Bar-Raiser strictness."
  },
  {
    icon: FileCheck2,
    title: "Hiring Committee Scorecards",
    description:
      "End every mock session with a Hire / Lean Hire / No Hire verdict, red-flag breakdown, and side-by-side Top 1% answer comparisons."
  },
  {
    icon: BookOpen,
    title: "Annual Original Question Bank",
    description:
      "Curated, scenario-driven problems across DSA, System Design, Frontend, Databases, and Behavioral rounds—automatically refreshed every year."
  },
  {
    icon: Code2,
    title:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Practice, Code & Voice Modes"
        : "Practice & Voice Modes",
    description:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Write structured responses, run code in Monaco Editor, or practice spoken answers with real-time browser transcription."
        : "Write structured engineering responses, sketch solution blueprints, or practice spoken answers with real-time browser transcription."
  },
  {
    icon: BarChart3,
    title: "Verified Skill & Streak Analytics",
    description:
      "Track real evaluation scores, topic mastery, 26-week activity heatmaps, and SM-2 spaced-repetition review intervals."
  },
  {
    icon: ShieldCheck,
    title: "Focus Tracking & Reports",
    description:
      "Fullscreen mock sessions with informational focus tracking, downloadable PDF transcripts, and automated email summaries."
  }
];

export default function Landing() {
  const { isAuthenticated } = useAuth();
  const [annual, setAnnual] = useState(false);
  const proPrice = annual ? "₹4,990/yr" : "₹499/mo";
  const currentYear = new Date().getUTCFullYear();

  return (
    <PageWrapper className="bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Hero */}
      <section className="border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-24 lg:px-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              {currentYear} Question Bank · Adaptive Mock Engine
            </div>
            <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
              Technical interview practice built like the real loop.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 dark:text-slate-400 sm:text-lg">
              Upload your resume or pick an engineering track. Defend your design decisions under strict
              follow-up probing, and review an objective hiring-committee scorecard afterward.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={isAuthenticated ? "/dashboard" : "/signup"}
                className={buttonStyles({ variant: "primary", size: "lg" })}
              >
                {isAuthenticated ? "Go to dashboard" : "Start practicing free"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#workflow" className={buttonStyles({ variant: "outline", size: "lg" })}>
                See how evaluation works
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>100-point rubric grading</span>
              <span>·</span>
              <span>Resume-grounded probing</span>
              <span>·</span>
              <span>PDF &amp; email scorecards</span>
            </div>
          </div>

          {/* Realistic Product Preview */}
          <div className="rounded-2xl border border-slate-200 bg-slate-950 p-5 text-slate-100 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white">
                  <Terminal className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-white">Mock Room · Zara</p>
                  <p className="text-[11px] text-slate-400">Phase: Pushback · Strictness: Ruthless</p>
                </div>
              </div>
              <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-300">
                18:42
              </span>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-5">
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5">
                <span className="font-semibold text-blue-400">Interviewer</span>
                <p className="mt-1 text-slate-200">
                  You mentioned Redis cut API latency. What was your p99 baseline before caching, and how do
                  you prevent cache stampedes when a hot key expires?
                </p>
              </div>
              <div className="ml-6 rounded-xl border border-blue-500/30 bg-blue-600/15 p-3.5">
                <span className="font-semibold text-blue-300">Candidate</span>
                <p className="mt-1 text-slate-200">
                  p99 dropped from 420ms to 38ms. For stampedes we used singleflight request coalescing plus
                  randomized TTL jitter and stale-while-revalidate.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Post-Interview Verdict
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  Hire · 84 / 100
                </span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {[
                  ["Correctness", "34/40"],
                  ["Depth", "22/25"],
                  ["Examples", "16/20"],
                  ["Clarity", "12/15"]
                ].map(([label, val]) => (
                  <div key={label} className="rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-2">
                    <div className="font-mono text-xs font-semibold text-white">{val}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section id="workflow" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white sm:text-3xl">
            How a session works
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
            Structured around how real engineering interviews evaluate signal—not generic chat praise.
          </p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            [
              "01",
              "Configure round & source",
              "Pick a track from the annual question bank or upload your PDF resume. Choose difficulty, duration, and interviewer strictness."
            ],
            [
              "02",
              "Answer under realistic follow-ups",
              "Progress through Intro, Core Grilling, Pushback, and Closing phases while server-side timers and informational focus tracking stay active."
            ],
            [
              "03",
              "Review your hiring scorecard",
              "Get a structured Hire / Lean Hire / No Hire decision, red-flag summary, and What You Said vs. Top 1% Answer breakdowns."
            ]
          ].map(([step, title, desc]) => (
            <Card key={step}>
              <CardContent>
                <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {step}
                </span>
                <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">{desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Capabilities */}
      <section
        id="features"
        className="border-y border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white sm:text-3xl">
              Built for deliberate technical prep
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
              Every module writes to your unified skill and session history so your analytics reflect real
              progress.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="bg-slate-50/40 dark:bg-slate-900">
                  <CardContent>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                      <Icon className="h-4 w-4" />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white sm:text-3xl">
              Simple, transparent plans
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Start free, upgrade when you are actively interviewing.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-sm font-medium dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={`rounded-md px-3.5 py-1.5 transition-colors ${
                !annual
                  ? "bg-slate-900 text-white dark:bg-blue-600"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={`rounded-md px-3.5 py-1.5 transition-colors ${
                annual
                  ? "bg-slate-900 text-white dark:bg-blue-600"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              Annual (2 months free)
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            {
              name: "Free",
              price: "₹0",
              desc: "Daily practice and core evaluation.",
              items: ["5 questions per day", "100-pt rubric feedback", "Skill & streak tracking"],
              cta: "Start free",
              to: "/signup",
              featured: false
            },
            {
              name: "Pro",
              price: proPrice,
              desc: "Full mock interviews and resume drills.",
              items: [
                "Unlimited questions & sessions",
                "Adaptive Mock Room (all strictness levels)",
                "Expected answers & Top 1% comparisons",
                "Company-targeted packs"
              ],
              cta: "Go Pro",
              to: "/pricing",
              featured: true
            },
            {
              name: "Enterprise",
              price: "Custom",
              desc: "For university placement cells & bootcamps.",
              items: ["Cohort analytics", "Custom interview rubrics", "Dedicated API quotas"],
              cta: "View plans",
              to: "/pricing",
              featured: false
            }
          ].map((tier) => (
            <Card key={tier.name} className={tier.featured ? "border-blue-600 ring-1 ring-blue-600/20" : ""}>
              <CardContent className="flex h-full flex-col">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{tier.name}</h3>
                  {tier.featured ? (
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      Recommended
                    </span>
                  ) : null}
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-950 dark:text-white">
                  {tier.price}
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{tier.desc}</p>
                <ul className="mt-5 flex-1 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                  {tier.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={isAuthenticated && tier.name === "Free" ? "/dashboard" : tier.to}
                  className={buttonStyles({
                    variant: tier.featured ? "secondary" : "outline",
                    className: "mt-6 w-full"
                  })}
                >
                  {tier.cta}
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 dark:text-slate-400 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
            <Terminal className="h-4 w-4" />
            InterviewGPT
          </div>
          <div className="flex flex-wrap gap-6">
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/pricing">
              Pricing
            </Link>
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/questions">
              Question Bank
            </Link>
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/terms">
              Terms
            </Link>
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/privacy">
              Privacy &amp; AI Policy
            </Link>
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/refund">
              Refunds
            </Link>
            <Link className="hover:text-slate-900 dark:hover:text-white" to="/login">
              Log in
            </Link>
          </div>
        </div>
      </footer>
    </PageWrapper>
  );
}

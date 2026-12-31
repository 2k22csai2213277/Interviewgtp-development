import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Code2,
  FileCheck2,
  Mic,
  ShieldCheck,
  Target
} from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { buttonStyles } from "../components/ui/Button";
import { useAuth } from "../hooks/useAuth";

const FEATURE_GROUPS = [
  {
    icon: Bot,
    title: "Adaptive Mock Room",
    description:
      "Multi-stage interview simulations with Zara moving across Intro, Core Grilling, Pushback, and Closing phases. Select Friendly, Standard, or Ruthless strictness to match your target bar."
  },
  {
    icon: FileCheck2,
    title: "100-Point Rubric Scorecards",
    description:
      "Every evaluation breaks down correctness, depth, concrete examples, and clarity—plus Hire / Lean Hire / No Hire verdicts and Top 1% answer comparisons on Pro."
  },
  {
    icon: BookOpen,
    title: "Original Question Bank",
    description:
      "Scenario-based problems spanning DSA, System Design, Frontend, Backend, Databases, and Behavioral rounds—curated for real engineering loops."
  },
  {
    icon: Mic,
    title: "Voice Practice Studio",
    description:
      "Rehearse answers out loud using browser speech recognition, inspect your live transcript, edit drafts locally, and practice pacing with a built-in timer."
  },
  {
    icon: Code2,
    title:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Code Editor & Execution"
        : "Structured Response Editor",
    description:
      import.meta.env.VITE_CODE_EXEC_ENABLED === "true"
        ? "Write and test technical solutions directly in Monaco Editor with syntax highlighting tuned for light and dark Summit themes."
        : "Draft clear architecture notes, complexity trade-offs, and pseudo-code inside a distraction-free session workspace."
  },
  {
    icon: BarChart3,
    title: "Skill & Streak Analytics",
    description:
      "Track real evaluated answers across topics, view 26-week activity heatmaps, monitor streaks, and revisit weaker concepts via spaced repetition."
  },
  {
    icon: Target,
    title: "Resume-Grounded Drills",
    description:
      "Upload your PDF resume with explicit AI processing consent to generate follow-up questions anchored to the systems you have actually shipped."
  },
  {
    icon: ShieldCheck,
    title: "Reports & Privacy Controls",
    description:
      "Export downloadable PDF session reports, control leaderboard opt-in visibility, and delete uploaded resumes directly from your workspace."
  }
];

export default function Features() {
  const { isAuthenticated } = useAuth();

  return (
    <PageWrapper className="bg-canvas text-ink">
      <section className="summit-hero border-b border-border-default py-16 sm:py-24">
        <img
          src="/summit.webp"
          alt=""
          className="summit-hero-bg opacity-55 dark:opacity-20"
          aria-hidden="true"
        />
        <div className="summit-hero-scrim" aria-hidden="true" />
        <div className="summit-container relative z-10 max-w-3xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">Features</p>
          <h1 className="summit-section-title mt-3 !text-[clamp(38px,5vw,60px)]">
            Every tool for <span className="summit-section-italic">calm preparation.</span>
          </h1>
          <p className="mt-5 text-base leading-7 text-muted sm:text-lg">
            InterviewGPT brings structured question banks, resume-grounded probing, voice rehearsal, and real
            rubric analytics into one quiet workspace.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to={isAuthenticated ? "/dashboard" : "/signup"}
              className={buttonStyles({ variant: "primary", size: "lg", className: "rounded-full px-6" })}
            >
              {isAuthenticated ? "Open dashboard" : "Start practicing free"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pricing"
              className={buttonStyles({
                variant: "outline",
                size: "lg",
                className: "rounded-full bg-white/90 px-6 dark:bg-slate-900/90"
              })}
            >
              Compare plans
            </Link>
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="summit-container grid gap-5 md:grid-cols-2">
          {FEATURE_GROUPS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="summit-card summit-card-hover p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-lg font-semibold text-ink">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted">{item.description}</p>
              </article>
            );
          })}
        </div>
      </section>

      <PublicFooter />
    </PageWrapper>
  );
}

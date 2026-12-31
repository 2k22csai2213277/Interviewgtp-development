import { Link } from "react-router-dom";
import { ArrowRight, Compass, Shield, Sparkles } from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { buttonStyles } from "../components/ui/Button";

const PRINCIPLES = [
  {
    icon: Compass,
    title: "Structured over vague praise",
    description:
      "Real interviews reward clarity, trade-offs, and concrete evidence. Every evaluation scores against explicit rubric dimensions instead of generic encouragement."
  },
  {
    icon: Shield,
    title: "Transparent & privacy-conscious",
    description:
      "Resume parsing requires explicit consent before reaching AI providers, leaderboard display names are opt-in, and your uploaded files stay under your control."
  },
  {
    icon: Sparkles,
    title: "Real progress tracking",
    description:
      "Dashboards, topic mastery bars, and streak calendars reflect actual evaluated answers—never inflated or simulated numbers."
  }
];

export default function About() {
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
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">About</p>
          <h1 className="summit-section-title mt-3 !text-[clamp(38px,5vw,60px)]">
            Built for clear thinking <span className="summit-section-italic">under pressure.</span>
          </h1>
          <p className="mt-5 text-base leading-7 text-muted sm:text-lg">
            InterviewGPT helps students, graduates, and experienced engineers prepare for technical and
            behavioral interviews through honest rubric-based feedback and adaptive mock practice.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="summit-container space-y-12">
          <div className="grid gap-5 md:grid-cols-3">
            {PRINCIPLES.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="summit-card p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="mt-4 font-display text-lg font-semibold text-ink">{item.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-muted">{item.description}</p>
                </article>
              );
            })}
          </div>

          <div className="summit-card flex flex-wrap items-center justify-between gap-6 p-6 sm:p-8">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-semibold text-ink">Independent practice platform</h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                Company-style practice categories are curated independently to help candidates prepare for
                common interview formats. InterviewGPT is not affiliated with or endorsed by any third-party
                employer.
              </p>
            </div>
            <Link
              to="/signup"
              className={buttonStyles({ variant: "primary", size: "lg", className: "rounded-full px-6" })}
            >
              Start practicing free
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </PageWrapper>
  );
}

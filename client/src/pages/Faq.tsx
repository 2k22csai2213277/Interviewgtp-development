import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { cn } from "../lib/utils";

const ALL_FAQS = [
  {
    q: "How does InterviewGPT evaluate my answers?",
    a: "Every answer is scored on a 100-point rubric covering correctness, technical depth, concrete examples, and communication clarity. Mock interviews conclude with a structured hiring-committee scorecard."
  },
  {
    q: "What is included in the Free plan?",
    a: "The Free tier includes 5 AI evaluations per day, 1 mock interview per month, 1 uploaded resume, 100-point rubric feedback, and full access to skill and streak analytics with no credit card required."
  },
  {
    q: "What changes when I upgrade to Pro or Annual?",
    a: "Pro raises limits to 200 AI evaluations per day, 50 mock interviews per month, and up to 20 uploaded resumes, plus Expected Answers, Top 1% comparisons, and Company Packs. Annual billing (₹4,990/yr) saves ₹998 compared to paying ₹499/mo."
  },
  {
    q: "How are payments and cancellations handled?",
    a: "Subscriptions are billed securely in INR (₹) via Stripe Checkout. Pro subscribers can manage their payment method or cancel anytime from Settings → Manage billing."
  },
  {
    q: "How is my resume processed?",
    a: "Before uploading a PDF, you must explicitly consent to sending extracted text to third-party AI providers (Gemini / OpenAI) solely to generate tailored questions and evaluate responses. You can delete uploaded resumes anytime."
  },
  {
    q: "Does InterviewGPT store my microphone audio?",
    a: "No. Voice Practice uses your browser's built-in speech recognition to transcribe locally into text drafts. InterviewGPT does not record or store raw audio files."
  },
  {
    q: "Is my real name shown on the public leaderboard?",
    a: "Only if you explicitly opt in and set a display name in Settings. Otherwise your profile appears anonymously."
  },
  {
    q: "Are the company practice packs affiliated with those companies?",
    a: "No. Company-style tracks are independent preparation resources inspired by common engineering interview formats and are not affiliated with or endorsed by any employer."
  }
];

export default function Faq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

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
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">FAQ</p>
          <h1 className="summit-section-title mt-3 !text-[clamp(38px,5vw,60px)]">
            Frequently asked <span className="summit-section-italic">questions.</span>
          </h1>
          <p className="mt-5 text-base leading-7 text-muted sm:text-lg">
            Clear answers on evaluations, plans, privacy, voice practice, and mock interviews.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="summit-container max-w-3xl">
          <div className="divide-y divide-border-default rounded-2xl border border-border-default bg-surface shadow-card">
            {ALL_FAQS.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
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

          <p className="mt-8 text-center text-sm text-muted">
            Still have a question?{" "}
            <Link to="/contact" className="font-semibold text-accent-text hover:underline">
              Contact support →
            </Link>
          </p>
        </div>
      </section>

      <PublicFooter />
    </PageWrapper>
  );
}

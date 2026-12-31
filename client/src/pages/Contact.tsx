import { Link } from "react-router-dom";
import { Mail, FileText, ShieldCheck } from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { LEGAL_CONFIG } from "../config/legal";

export default function Contact() {
  const email = LEGAL_CONFIG.supportEmail || "Not configured";
  const hasRealEmail = email.includes("@");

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
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent-text">Contact</p>
          <h1 className="summit-section-title mt-3 !text-[clamp(38px,5vw,60px)]">
            How to <span className="summit-section-italic">reach us.</span>
          </h1>
          <p className="mt-5 text-base leading-7 text-muted sm:text-lg">
            Questions about your account, billing, privacy controls, or feedback on the practice workspace.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="summit-container grid gap-5 md:grid-cols-3">
          <article className="summit-card p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink">Support email</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              For account help, billing inquiries, or bug reports, write to our support contact.
            </p>
            {hasRealEmail ? (
              <a
                href={`mailto:${email}`}
                className="mt-4 inline-block break-all text-sm font-semibold text-accent-text hover:underline"
              >
                {email}
              </a>
            ) : (
              <p className="mt-4 text-sm font-medium text-subtle">{email}</p>
            )}
          </article>

          <article className="summit-card p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink">Policies &amp; refunds</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Review terms of use, subscription refund rules, and AI processing disclosures anytime.
            </p>
            <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold text-accent-text">
              <Link to="/terms" className="hover:underline">
                Terms
              </Link>
              <Link to="/refund" className="hover:underline">
                Refunds
              </Link>
            </div>
          </article>

          <article className="summit-card p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-semibold text-ink">Privacy requests</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Manage leaderboard visibility in Settings or review our data handling policy.
            </p>
            <Link
              to="/privacy"
              className="mt-4 inline-block text-sm font-semibold text-accent-text hover:underline"
            >
              Privacy &amp; AI Policy →
            </Link>
          </article>
        </div>
      </section>

      <PublicFooter />
    </PageWrapper>
  );
}

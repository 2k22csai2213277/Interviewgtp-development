import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Check, Copy, Mail } from "lucide-react";
import toast from "react-hot-toast";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { Button, buttonStyles } from "../components/ui/Button";
import { LEGAL_CONFIG } from "../config/legal";

const CONTACT_TOPICS = [
  "Practice and feedback",
  "My account",
  "Subscriptions and billing",
  "Privacy",
  "Product suggestion"
] as const;

export default function Contact() {
  const email = LEGAL_CONFIG.supportEmail || "Not configured";
  const hasRealEmail = email.includes("@");

  const [topic, setTopic] = useState<string>(CONTACT_TOPICS[0]);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const trimmedMessage = message.trim();
  const subject = `[InterviewGPT] ${topic}`;
  const draftText = trimmedMessage ? `Subject: ${subject}\n\n${trimmedMessage}` : `Subject: ${subject}`;
  const gmailComposeHref = hasRealEmail
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(
        subject
      )}${trimmedMessage ? `&body=${encodeURIComponent(trimmedMessage)}` : ""}`
    : undefined;

  const handleCopyDraft = async () => {
    if (!trimmedMessage) return;
    try {
      await navigator.clipboard.writeText(draftText);
      setCopied(true);
      toast.success("Draft copied to clipboard");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy draft. Please copy your message manually.");
    }
  };

  return (
    <PageWrapper className="bg-canvas text-ink">
      <section className="summit-container grid items-center gap-[26px] py-[52px] md:grid-cols-2 md:gap-[5%] md:py-[100px] lg:gap-[9%]">
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">Contact</p>
          <h1 className="summit-section-title mt-3 mb-7 max-[759px]:mb-[18px]">
            How can we <span className="summit-section-italic">help?</span>
          </h1>
          <p className="max-w-[46ch] text-[17px] leading-[1.7] tracking-[-0.014em] text-muted">
            For a problem with a session, include the page and what happened. Leave out passwords, payment
            details and private resume information.
          </p>

          {hasRealEmail ? (
            <a
              href={`mailto:${email}`}
              className="my-5 inline-block break-all font-semibold text-accent-text hover:underline"
            >
              {email}
            </a>
          ) : (
            <p className="my-5 text-sm font-medium text-subtle">{email}</p>
          )}

          <Link
            to="/faq"
            className="flex w-fit items-center gap-2 text-sm font-semibold text-ink transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            <BookOpen className="h-[17px] w-[17px]" aria-hidden="true" />
            <span>Browse the FAQ</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="summit-card space-y-5 rounded-xl border border-border-default bg-surface p-5 sm:p-8">
          <label className="block text-sm font-semibold text-ink">
            What&rsquo;s this about?
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-2 block h-11 w-full rounded-lg border border-border-default bg-surface px-3 font-normal text-ink transition-colors hover:border-border-strong focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/25 dark:focus:border-blue-400"
            >
              {CONTACT_TOPICS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-semibold text-ink">
            Message
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              maxLength={1200}
              placeholder="How can we help?"
              className="mt-2 block w-full resize-y rounded-lg border border-border-default bg-surface p-3 font-normal text-ink placeholder:text-subtle transition-colors hover:border-border-strong focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/25 dark:focus:border-blue-400"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            {gmailComposeHref ? (
              <a
                href={gmailComposeHref}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonStyles({
                  variant: "primary",
                  size: "md",
                  className: "min-h-10 px-4 py-2.5 text-sm"
                })}
              >
                <Mail className="h-[17px] w-[17px]" aria-hidden="true" />
                Open email app
              </a>
            ) : (
              <Button type="button" variant="primary" size="md" disabled>
                <Mail className="h-[17px] w-[17px]" aria-hidden="true" />
                Open email app
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={!trimmedMessage}
              onClick={() => void handleCopyDraft()}
              className="min-h-10 px-4 py-2.5 text-sm"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy draft"}
            </Button>
          </div>

          <p className="text-xs text-subtle">
            {hasRealEmail
              ? "Opens Gmail in a new tab so you can review and send your message."
              : "Support email is not configured yet. Copy your draft above to save it."}
          </p>
        </div>
      </section>

      <PublicFooter />
    </PageWrapper>
  );
}

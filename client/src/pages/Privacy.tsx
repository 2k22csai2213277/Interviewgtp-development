import { LegalDocument } from "../components/layout/LegalDocument";
import { LEGAL_CONFIG } from "../config/legal";

export default function Privacy() {
  return (
    <LegalDocument
      title="Privacy & AI Data-Processing Policy"
      subtitle={`Effective Date: ${LEGAL_CONFIG.effectiveDate} · Data Controller: ${LEGAL_CONFIG.companyName} · Privacy Contact: ${LEGAL_CONFIG.supportEmail}`}
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">1. Data We Collect</h2>
        <p>
          {LEGAL_CONFIG.companyName} collects account identity metadata (name, email, timezone via Supabase
          Auth), practice answers, code submissions, mock interview transcripts, optional uploaded resume
          PDFs, and Stripe or Razorpay customer/plan identifiers needed to operate InterviewGPT.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          2. Third-Party AI Providers &amp; Data Processing Note
        </h2>
        <p>
          When you submit interview answers, run mock interviews, or upload a resume with explicit consent,
          relevant prompts, excerpts, or resume skills are transmitted over encrypted HTTPS to third-party AI
          model providers (Groq, Google Gemini and/or OpenAI) strictly to generate feedback, follow-up
          questions, and rubrics. If a provider fails, another eligible provider may process the same content.
          Candidate data is excluded from unpaid Gemini requests. Personal contact fields are stripped from
          shared bank records, and server evaluation logs store SHA-256 answer hashes by default with
          automated 30-day retention purging.
        </p>
        <p>
          When you use voice input in Voice Practice, Mock Room, or practice answers, speech-to-text is
          performed by your browser&apos;s built-in speech recognition service (Web Speech API), which may
          send audio to your browser vendor&apos;s servers under that vendor&apos;s privacy policy.
          InterviewGPT does not receive or store raw audio recordings.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          3. Cookies, Local Storage &amp; Telemetry
        </h2>
        <p>
          Essential browser storage is used for authentication PKCE sessions, theme preference, and unsaved
          answer or voice practice transcripts (which remain on your device until you clear them, sign out, or
          delete your account). Optional error and performance telemetry (Sentry) is disclosed in our consent
          banner and avoids logging credentials or payment details.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          4. Infrastructure Sub-Processors &amp; Retention
        </h2>
        <p>
          In addition to Groq, Google Gemini and OpenAI, InterviewGPT uses Supabase (authentication,
          PostgreSQL database, and private resume storage), Stripe and Razorpay (checkout and recurring
          billing), Render (application hosting), Resend (optional transactional email), Upstash Redis (rate
          limiting and caching), and Sentry (optional error telemetry).
        </p>
        <p>
          Your account profile, practice history, evaluations, and uploaded resumes are retained until you
          delete them or delete your account. Server AI evaluation logs are hashed by default and
          automatically purged after 30 days.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          5. Export, Account Deletion &amp; Privacy Requests
        </h2>
        <p>
          You can download a portable JSON copy of your stored data, delete individual uploaded resumes, or
          permanently delete your account (which also cancels active Stripe or Razorpay subscriptions and
          removes stored files) from the Settings page at any time. For privacy requests or grievances under{" "}
          {LEGAL_CONFIG.jurisdiction} law, contact {LEGAL_CONFIG.supportEmail} or{" "}
          {LEGAL_CONFIG.mailingAddress}.
        </p>
      </section>
    </LegalDocument>
  );
}

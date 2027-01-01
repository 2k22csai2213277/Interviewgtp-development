import { LegalDocument } from "../components/layout/LegalDocument";
import { LEGAL_CONFIG } from "../config/legal";

export default function Terms() {
  return (
    <LegalDocument
      title="Terms of Service"
      subtitle={`Effective Date: ${LEGAL_CONFIG.effectiveDate} · Operator: ${LEGAL_CONFIG.companyName} · Contact: ${LEGAL_CONFIG.supportEmail}`}
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          1. Acceptance &amp; Eligibility
        </h2>
        <p>
          By creating an account or accessing InterviewGPT operated by {LEGAL_CONFIG.companyName}
          (&ldquo;Provider&rdquo;), you agree to these Terms of Service under the laws of{" "}
          {LEGAL_CONFIG.jurisdiction}. You must be at least 16 years old (or applicable age of digital consent
          in your jurisdiction) to use the service.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          2. Subscriptions &amp; Usage Limits
        </h2>
        <p>
          Free accounts include daily evaluation, monthly mock-interview, and resume limits enforced
          server-side. Paid Pro subscriptions renew automatically at the selected billing interval through
          Stripe or Razorpay until canceled in billing settings or the mandate ends. A one-time pass lasts 30
          days without renewal. Prices are displayed in INR unless stated otherwise at checkout, and
          applicable taxes may apply. Attempting to bypass usage quotas, RLS restrictions, or sandbox
          isolation violates these terms.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          3. Acceptable Use &amp; AI Limitations
        </h2>
        <p>
          AI evaluations, scores, and feedback are automated training tools and do not guarantee employment
          outcomes. You retain ownership of answers and resumes you submit, granting{" "}
          {LEGAL_CONFIG.companyName} a limited license to process them solely to deliver feedback and
          analytics.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">4. Liability &amp; Contact</h2>
        <p>
          The service is provided &ldquo;as is&rdquo; to the fullest extent permitted under{" "}
          {LEGAL_CONFIG.jurisdiction} law. Legal notices and support inquiries may be sent to{" "}
          {LEGAL_CONFIG.supportEmail} or {LEGAL_CONFIG.mailingAddress}.
        </p>
      </section>
    </LegalDocument>
  );
}

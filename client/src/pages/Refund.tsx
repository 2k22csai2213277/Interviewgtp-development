import { LegalDocument } from "../components/layout/LegalDocument";
import { LEGAL_CONFIG } from "../config/legal";

export default function Refund() {
  return (
    <LegalDocument
      title="Refund Policy"
      subtitle={`Effective Date: ${LEGAL_CONFIG.effectiveDate} · Billing Entity: ${LEGAL_CONFIG.companyName} · Billing Support: ${LEGAL_CONFIG.supportEmail}`}
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          1. Subscription Cancellations
        </h2>
        <p>
          You may cancel your monthly or annual Pro subscription anytime via the billing controls on the
          Settings page. Cancellation prevents future renewals while preserving Pro access through the end of
          the already-paid billing period.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          2. Refund Eligibility Window
        </h2>
        <p>
          {LEGAL_CONFIG.refundWindow} first-time purchase refunds are available for annual or initial monthly
          Pro plans if requested before substantial metered AI usage occurs. Renewal charges after the renewal
          date are non-refundable unless required by consumer law in {LEGAL_CONFIG.jurisdiction}.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">3. How to Request a Refund</h2>
        <p>
          Email {LEGAL_CONFIG.supportEmail} from your registered account address with your Stripe or Razorpay
          receipt or checkout timestamp. Approved refunds are returned to the original payment method within
          5–10 business days.
        </p>
      </section>
    </LegalDocument>
  );
}

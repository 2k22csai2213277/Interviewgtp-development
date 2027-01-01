# Staging checkout

Use the staging database, test-mode provider accounts and staging API host. Apply migrations 026 (Groq telemetry) and 027 (checkout) after 021, before releasing the server. The existing Stripe transaction mirror now includes Razorpay entries distinguished by event type and gateway-prefixed receipt IDs. Keep all secrets on the backend. Set the worker's payment credentials too if running account deletion in a separate process.

## Razorpay

1. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET. The first configured CORS origin should be the staging frontend for the payment link return URL.
2. Configure the [Razorpay webhook](https://razorpay.com/docs/webhooks/validate-test/) at `/api/razorpay/webhook`. Subscribe to `payment_link.paid`, `subscription.charged`, `subscription.cancelled`, `subscription.completed`, `subscription.expired` and `refund.processed`. Use the same webhook secret as the server. Preserve the raw request body.
3. The one-time [payment link](https://razorpay.com/docs/api/payments/payment-links/create-standard/) is INR 499 for 30 days. For [subscriptions](https://razorpay.com/docs/api/payments/subscriptions/create-subscription/), create monthly INR 499 and yearly INR 4,990 plans with interval 1. Set RAZORPAY_MONTHLY_PLAN_ID and RAZORPAY_ANNUAL_PLAN_ID. Hosted mandates are limited to 120 monthly or 10 annual charges. Check UPI and recurring payment availability in the merchant account.
4. Settings requests [cancellation at cycle end](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/) for active subscriptions. Account deletion cancels immediately. A full refund revokes the matching current access grant. Cancel recurring mandates separately when appropriate.

## Stripe

Keep STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRO_MONTHLY_PRICE_ID and STRIPE_PRO_ANNUAL_PRICE_ID. Use matching INR recurring prices. The 30-day pass uses a [Checkout Session](https://docs.stripe.com/api/checkout/sessions/create) with server-set INR 499. Keep the subscription, invoice, refund and dispute events at `/api/stripe/webhook` and enable `checkout.session.completed` and `checkout.session.async_payment_succeeded`.

## Verification

- Confirm both gateways appear on Pricing and verify their configuration indicators in Admin Payments. Indicators check environment variables only.
- With test accounts, complete a pass and a subscription per gateway. Check the ledger, profile, paid period and cancellation. Reload Settings after webhook delivery. Access expires on the next uncached authenticated profile load.
- A second checkout for the same plan and provider resumes the pending link. Other options are locked for up to 36 minutes. Hosted URLs expire after 35 minutes. Check webhook delivery failures in both dashboards and replay failed deliveries before retrying payment.
- Check duplicate events, delayed renewals, refunds and denied payments. Browser redirects never grant access.

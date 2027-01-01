import { Check } from "lucide-react";
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { PageContainer } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { PublicFooter } from "../components/layout/PublicFooter";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent } from "../components/ui/Card";
import { useAuth } from "../hooks/useAuth";
import { api } from "../services/api";

export default function Pricing() {
  const navigate = useNavigate();
  const { isAuthenticated, profile } = useAuth();
  const [loadingTier, setLoadingTier] = useState<string | null>(null);

  type Term = "monthly" | "annual" | "once";
  type Gateway = "stripe" | "razorpay";
  const [once, setOnce] = useState(false);
  const [gateways, setGateways] = useState<{ stripe: boolean; razorpay: Record<Term, boolean> }>();
  const [choice, setChoice] = useState<Gateway>();
  useEffect(() => {
    void api
      .get("/api/razorpay/options")
      .then(({ data }) => setGateways(data))
      .catch(() => undefined);
  }, []);
  const gatewayFor = (term: Term): Gateway => {
    if (!gateways?.razorpay?.[term]) return "stripe";
    if (!gateways.stripe) return "razorpay";
    return (
      choice ??
      (["Asia/Calcutta", "Asia/Kolkata"].includes(Intl.DateTimeFormat().resolvedOptions().timeZone)
        ? "razorpay"
        : "stripe")
    );
  };
  const isPro = isAuthenticated && profile?.plan === "pro";
  const isFreeCurrent = isAuthenticated && profile?.plan !== "pro";

  const startCheckout = async (tier: string, interval: Term) => {
    if (!isAuthenticated) {
      void navigate("/signup");
      return;
    }

    setLoadingTier(tier);
    try {
      const { data } = await api.post<{ url: string }>(`/api/${gatewayFor(interval)}/create-checkout`, {
        interval,
        successUrl: `${window.location.origin}/dashboard?upgraded=true`,
        cancelUrl: `${window.location.origin}/pricing`
      });
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error("Unable to start checkout.");
      }
    } catch {
      // Error toast handled by axios interceptor.
    } finally {
      setLoadingTier(null);
    }
  };

  const plans = [
    {
      name: "Free",
      price: "₹0",
      items: [
        "5 answer evaluations per day",
        "1 mock interview per month",
        "1 stored resume",
        "Skill tracking and session history"
      ],
      actionLabel: isAuthenticated ? "Go to dashboard" : "Start free",
      variant: "outline" as const,
      disabled: false,
      badge: isFreeCurrent ? "Current plan" : null,
      onClick: () => navigate(isAuthenticated ? "/dashboard" : "/signup"),
      helperText: null,
      featured: false
    },
    {
      name: "Pro",
      price: once ? "₹499 / 30 days" : "₹499/mo",
      items: [
        "200 answer evaluations per day",
        "50 mock interviews per month",
        "20 stored resumes",
        "Premium questions and answer comparisons"
      ],
      actionLabel: isPro ? "Current plan" : "Upgrade to Pro",
      variant: isPro ? ("outline" as const) : ("primary" as const),
      disabled: isPro,
      badge: isPro ? "Current plan" : once ? "One-time" : "Monthly",
      onClick: isPro ? undefined : () => startCheckout("Pro", once ? "once" : "monthly"),
      helperText: null,
      featured: true
    },
    {
      name: "Annual",
      price: "₹4,990/yr",
      items: [
        "200 answer evaluations per day",
        "50 mock interviews per month",
        "20 stored resumes",
        "All Pro features, billed annually"
      ],
      actionLabel: isPro ? "Included in your plan" : "Choose Annual",
      variant: "outline" as const,
      disabled: isPro,
      badge: "Save ₹998",
      onClick: isPro ? undefined : () => startCheckout("Annual", "annual"),
      helperText: isPro ? "Already on Pro. Manage billing in Settings." : null,
      featured: false
    }
  ];

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="max-w-[1184px] py-14 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">Pricing</p>
          <h1 className="summit-section-title mt-3">
            Practice at <span className="summit-section-italic">your pace.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[16px] leading-[1.65] text-muted sm:text-[17px]">
            Start with a free mock interview every month. Choose Pro for more rounds and access to premium
            questions.
          </p>
        </div>

        <div className="mt-12 grid items-stretch gap-5 md:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={
                plan.featured
                  ? "summit-plan-featured rounded-[22px] border-2 border-blue-600 dark:border-blue-400"
                  : "rounded-[22px] border-border-default bg-surface shadow-card"
              }
            >
              <CardContent className="flex h-full flex-col p-6 sm:p-8">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    className={`font-display text-[19px] font-semibold ${
                      plan.featured ? "text-accent-text" : "text-ink"
                    }`}
                  >
                    {plan.name}
                  </h2>
                  {plan.badge ? <Badge tone={plan.featured ? "indigo" : "gray"}>{plan.badge}</Badge> : null}
                </div>
                <p className="mt-4 font-display text-[36px] font-bold tracking-[-0.04em] text-ink">
                  {plan.price}
                </p>
                <div className="my-5 h-px bg-border-default" />
                <ul className="flex-1 space-y-3 text-[14.5px] text-muted">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {plan.onClick &&
                  plan.name !== "Free" &&
                  !isPro &&
                  (() => {
                    const term = plan.name === "Annual" ? "annual" : once ? "once" : "monthly";
                    return (
                      <div className="mt-5 space-y-3 text-sm text-ink">
                        {plan.name === "Pro" && (
                          <label className="block">
                            Billing
                            <select
                              className="mt-1 w-full rounded-lg border border-border-default bg-surface p-2"
                              value={term}
                              onChange={(e) => setOnce(e.target.value === "once")}
                            >
                              <option value="monthly">Monthly subscription</option>
                              <option value="once">One-time pass for 30 days</option>
                            </select>
                          </label>
                        )}
                        <label className="block">
                          Pay with
                          <select
                            aria-label={plan.name + " payment gateway"}
                            className="mt-1 w-full rounded-lg border border-border-default bg-surface p-2"
                            value={gatewayFor(term)}
                            onChange={(e) => setChoice(e.target.value as Gateway)}
                          >
                            <option value="razorpay" disabled={!gateways?.razorpay?.[term]}>
                              Razorpay - UPI and cards
                            </option>
                            <option value="stripe" disabled={gateways?.stripe === false}>
                              Stripe - cards
                            </option>
                          </select>
                        </label>
                        {gateways && !gateways.stripe && !gateways.razorpay?.[term] && (
                          <p role="status" className="text-sm text-muted">
                            Checkout unavailable for this plan.
                          </p>
                        )}
                        <p className="text-xs text-muted">
                          {term === "once"
                            ? "Expires after 30 days. No auto-renewal."
                            : term === "annual"
                              ? "Renews annually until cancelled."
                              : "Renews monthly until cancelled."}
                        </p>
                      </div>
                    );
                  })()}
                <Button
                  type="button"
                  variant={plan.variant}
                  disabled={
                    plan.disabled ||
                    Boolean(loadingTier) ||
                    (isAuthenticated &&
                      plan.name !== "Free" &&
                      gateways?.stripe === false &&
                      !gateways.razorpay?.[plan.name === "Annual" ? "annual" : once ? "once" : "monthly"])
                  }
                  className="mt-7 min-h-[46px] w-full rounded-[12px]"
                  loading={loadingTier === plan.name}
                  onClick={plan.onClick}
                >
                  {plan.actionLabel}
                </Button>
                {plan.helperText ? (
                  <p className="mt-2.5 text-center text-xs text-muted">{plan.helperText}</p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-10 text-center text-[13px] leading-6 text-subtle">
          <p>
            Prices are in Indian rupees. Checkout is hosted by Stripe or Razorpay, subject to availability.
            Review your total at checkout. Daily and monthly limits reset in UTC.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-5 font-semibold text-accent-text">
            <Link to="/refund" className="hover:underline">
              Refund policy
            </Link>
            <Link to="/faq" className="hover:underline">
              FAQ
            </Link>
            <Link to="/contact" className="hover:underline">
              Contact support
            </Link>
            {isPro ? (
              <button type="button" className="hover:underline" onClick={() => void navigate("/settings")}>
                Manage billing
              </button>
            ) : null}
          </div>
        </div>
      </PageContainer>
      {!isAuthenticated ? <PublicFooter /> : null}
    </PageWrapper>
  );
}

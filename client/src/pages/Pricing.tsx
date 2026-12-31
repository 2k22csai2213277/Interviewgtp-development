import { Check } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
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

  const isPro = isAuthenticated && profile?.plan === "pro";
  const isFreeCurrent = isAuthenticated && profile?.plan !== "pro";

  const startCheckout = async (tier: string, interval: "monthly" | "annual") => {
    if (!isAuthenticated) {
      void navigate("/signup");
      return;
    }

    setLoadingTier(tier);
    try {
      const { data } = await api.post<{ url: string }>("/api/stripe/create-checkout", {
        interval,
        successUrl: `${window.location.origin}/dashboard?upgraded=true`,
        cancelUrl: `${window.location.origin}/pricing`
      });
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error("Unable to start Stripe checkout.");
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
      subtitle: "Daily practice & core rubric grading",
      items: [
        "5 AI evaluations/day",
        "1 mock interview/month",
        "1 uploaded resume",
        "100-pt rubric feedback",
        "Skill & streak analytics"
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
      price: "₹499/mo",
      subtitle: "Built for active interview loops",
      items: [
        "200 AI evaluations/day",
        "50 mock interviews/month",
        "Up to 20 uploaded resumes",
        "Expected answers & Top 1% comparisons",
        "Company packs"
      ],
      actionLabel: isPro ? "Current plan" : "Upgrade to Pro",
      variant: isPro ? ("outline" as const) : ("primary" as const),
      disabled: isPro,
      badge: isPro ? "Current plan" : "Most popular",
      onClick: isPro ? undefined : () => startCheckout("Pro", "monthly"),
      helperText: null,
      featured: true
    },
    {
      name: "Annual",
      price: "₹4,990/yr",
      subtitle: "Save ₹998 annually",
      items: ["2 months free", "All Pro features & limits", "Full AI scorecard & feedback"],
      actionLabel: isPro ? "Included in your plan" : "Choose Annual",
      variant: "outline" as const,
      disabled: isPro,
      badge: null,
      onClick: isPro ? undefined : () => startCheckout("Annual", "annual"),
      helperText: isPro ? "Already on Pro. Manage billing in Settings." : null,
      featured: false
    }
  ];

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="max-w-6xl space-y-8 py-10 sm:py-12">
        <PageHeader title="Pricing" description="Free daily practice, Pro for high-volume interview loops." />
        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={
                plan.featured
                  ? "border-blue-600 bg-blue-50/60 shadow-elevated ring-1 ring-blue-600/20 dark:border-blue-400 dark:bg-blue-950/40"
                  : "summit-card-hover"
              }
            >
              <CardContent className="flex h-full flex-col p-6 sm:p-7">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-ink">{plan.name}</h2>
                  {plan.badge ? (
                    <Badge tone={plan.badge === "Most popular" ? "indigo" : "gray"}>{plan.badge}</Badge>
                  ) : null}
                </div>
                <p className="mt-4 font-display text-4xl font-bold tracking-[-0.03em] text-ink">
                  {plan.price}
                </p>
                <p className="mt-1.5 text-sm font-medium text-muted">{plan.subtitle}</p>
                <ul className="mt-6 flex-1 space-y-3 text-sm text-muted">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant={plan.variant}
                  disabled={plan.disabled}
                  className="mt-7 min-h-[44px] w-full"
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
        <p className="text-center text-xs text-subtle">
          Prices are displayed in INR (₹). Applicable taxes, if any, are calculated at Stripe checkout.
          {isPro ? (
            <>
              {" "}
              Need to cancel or update your payment method?{" "}
              <button
                type="button"
                className="font-medium text-accent-text underline hover:opacity-85"
                onClick={() => void navigate("/settings")}
              >
                Open Settings
              </button>
              .
            </>
          ) : null}
        </p>
      </PageContainer>
      {!isAuthenticated ? <PublicFooter /> : null}
    </PageWrapper>
  );
}

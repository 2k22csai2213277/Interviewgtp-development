import { Check } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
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
    <PageWrapper className="bg-canvas">
      <PageContainer className="max-w-6xl space-y-6">
        <PageHeader title="Pricing" description="Free daily practice, Pro for high-volume interview loops." />
        <div className="grid gap-5 md:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={plan.featured ? "border-blue-600 ring-1 ring-blue-600/20" : undefined}
            >
              <CardContent className="flex h-full flex-col">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">{plan.name}</h2>
                  {plan.badge ? (
                    <Badge tone={plan.badge === "Most popular" ? "indigo" : "gray"}>{plan.badge}</Badge>
                  ) : null}
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-ink">{plan.price}</p>
                <ul className="mt-5 flex-1 space-y-2.5 text-sm text-muted">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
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
                  className="mt-6 min-h-[44px] w-full"
                  loading={loadingTier === plan.name}
                  onClick={plan.onClick}
                >
                  {plan.actionLabel}
                </Button>
                {plan.helperText ? (
                  <p className="mt-2 text-center text-xs text-muted">{plan.helperText}</p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="text-center text-xs text-muted">
          Prices are displayed in INR (₹). Applicable taxes, if any, are calculated at Stripe checkout.
          {isPro ? (
            <>
              {" "}
              Need to cancel or update your payment method?{" "}
              <button
                type="button"
                className="font-medium text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
                onClick={() => void navigate("/settings")}
              >
                Open Settings
              </button>
              .
            </>
          ) : null}
        </p>
      </PageContainer>
    </PageWrapper>
  );
}

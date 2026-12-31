import { zodResolver } from "@hookform/resolvers/zod";
import { Chrome, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import toast from "react-hot-toast";
import { BrandLogo } from "../components/ui/BrandLogo";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { PageWrapper } from "../components/layout/PageWrapper";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../lib/supabase";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters")
});

type FormValues = z.infer<typeof schema>;

export default function Login() {
  const { loginMutation } = useAuth();
  const [oauthPending, setOauthPending] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" }
  });

  const googleLogin = async () => {
    setOauthPending(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
        }
      });
      if (error) toast.error(error.message);
    } finally {
      setOauthPending(false);
    }
  };

  const handlePasswordReset = async () => {
    const email = form.getValues("email").trim();
    if (!email || !z.string().email().safeParse(email).success) {
      toast.error("Enter your account email above first.");
      return;
    }
    setResetPending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/login`
      });
      if (error) throw error;
      toast.success("Password reset link sent to your email.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to send reset email");
    } finally {
      setResetPending(false);
    }
  };

  return (
    <PageWrapper className="min-h-[calc(100vh-78px)] bg-canvas text-ink">
      <div className="mx-auto grid min-h-[calc(100vh-78px)] max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-14">
        {/* Atmospheric Summit Panel — below form on mobile, left on desktop */}
        <section className="summit-mountain-panel order-2 flex flex-col justify-between p-7 sm:p-9 lg:order-1 lg:min-h-[540px]">
          <img src="/summit.webp" alt="" className="summit-panel-bg" aria-hidden="true" />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/90 via-white/75 to-blue-50/80 dark:from-slate-950/90 dark:via-slate-900/80 dark:to-slate-950/95"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col items-start gap-5">
            <BrandLogo size={32} />
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-xs font-semibold text-accent-text dark:border-blue-800/70 dark:bg-slate-900/90">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Supabase Authenticated Session
            </div>
            <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-[34px]">
              Pick up your loop <span className="summit-section-italic block">where you left off.</span>
            </h1>
            <p className="max-w-md text-sm leading-6 text-muted">
              Your answered sessions, topic mastery scores, spaced-repetition schedule, and hiring scorecards
              sync securely across devices.
            </p>
          </div>

          <div className="relative z-10 mt-8 space-y-2.5 text-sm">
            {[
              ["1. Resume & Role Context", "PDF / Track"],
              ["2. Adaptive Probing Phases", "Intro → Pushback"],
              ["3. Hiring Committee Verdict", "Hire / Lean / No"]
            ].map(([label, meta], idx) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 rounded-xl border border-border-default bg-white/95 px-4 py-3 shadow-xs backdrop-blur-sm dark:bg-slate-900/90"
              >
                <span className="font-medium text-ink">{label}</span>
                <span
                  className={
                    idx === 2
                      ? "font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                      : "font-mono text-xs text-subtle"
                  }
                >
                  {meta}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Form card — first on mobile, right on desktop */}
        <section className="summit-card order-1 p-6 shadow-elevated sm:p-9 lg:order-2">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
              Sign in to InterviewGPT
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Access your practice workspace, mock room, and analytics.
            </p>
          </div>

          <Button
            className="min-h-[44px] w-full"
            variant="outline"
            type="button"
            onClick={googleLogin}
            loading={oauthPending}
          >
            <Chrome className="h-4 w-4" aria-hidden="true" />
            Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-border-default" />
            <span className="text-xs font-semibold uppercase tracking-wide text-subtle">or with email</span>
            <span className="h-px flex-1 bg-border-default" />
          </div>

          <form className="space-y-4" onSubmit={form.handleSubmit((values) => loginMutation.mutate(values))}>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              {...form.register("email")}
              error={form.formState.errors.email?.message}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              {...form.register("password")}
              error={form.formState.errors.password?.message}
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={resetPending}
                className="text-sm font-medium text-accent-text hover:underline disabled:opacity-50"
                onClick={handlePasswordReset}
              >
                {resetPending ? "Sending reset link..." : "Forgot password?"}
              </button>
            </div>
            <Button type="submit" className="min-h-[44px] w-full" loading={loginMutation.isPending}>
              <Mail className="h-4 w-4" aria-hidden="true" />
              Log in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            New to InterviewGPT?{" "}
            <Link className="font-semibold text-accent-text hover:underline" to="/signup">
              Create an account
            </Link>
          </p>
        </section>
      </div>
    </PageWrapper>
  );
}

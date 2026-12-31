import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, Chrome } from "lucide-react";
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
  fullName: z.string().min(2, "Enter your name"),
  email: z.string().email("Enter a valid email"),
  password: z.string().min(10, "Password must be at least 10 characters")
});

type FormValues = z.infer<typeof schema>;

export default function Signup() {
  const { signupMutation } = useAuth();
  const [oauthPending, setOauthPending] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: "", email: "", password: "" }
  });

  const googleSignup = async () => {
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

          <div className="relative z-10 space-y-6">
            <BrandLogo size={32} />
            <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-[34px]">
              Structured feedback, <span className="summit-section-italic block">not generic praise.</span>
            </h1>
            <p className="max-w-md text-sm leading-6 text-muted">
              Create your workspace to practice annual curated problems, run timed resume mock interviews with
              Zara, and track real topic mastery.
            </p>
          </div>

          <ul className="relative z-10 mt-8 space-y-3 border-t border-border-default pt-6 text-sm text-ink">
            {[
              "100-point rubric breakdown per answer",
              "Friendly, Standard, and Ruthless interviewer modes",
              "Annual original question bank updates",
              "Exportable PDF & saved hiring scorecards"
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Form card — first on mobile, right on desktop */}
        <section className="summit-card order-1 p-6 shadow-elevated sm:p-9 lg:order-2">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
              Create your account
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Free access to daily questions and practice analytics.
            </p>
          </div>

          <Button
            className="min-h-[44px] w-full"
            variant="outline"
            type="button"
            onClick={googleSignup}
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

          <form className="space-y-4" onSubmit={form.handleSubmit((values) => signupMutation.mutate(values))}>
            <Input
              label="Full name"
              autoComplete="name"
              placeholder="Alex Rivera"
              {...form.register("fullName")}
              error={form.formState.errors.fullName?.message}
            />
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
              autoComplete="new-password"
              placeholder="At least 10 characters"
              {...form.register("password")}
              error={form.formState.errors.password?.message}
            />
            <Button type="submit" className="min-h-[44px] w-full" loading={signupMutation.isPending}>
              Create free account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>

          <p className="mt-4 text-center text-xs leading-5 text-subtle">
            By signing up, you agree to our{" "}
            <Link className="font-semibold text-accent-text hover:underline" to="/terms">
              Terms
            </Link>{" "}
            and{" "}
            <Link className="font-semibold text-accent-text hover:underline" to="/privacy">
              Privacy &amp; AI Processing Policy
            </Link>
            .
          </p>

          <p className="mt-6 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link className="font-semibold text-accent-text hover:underline" to="/login">
              Log in
            </Link>
          </p>
        </section>
      </div>
    </PageWrapper>
  );
}

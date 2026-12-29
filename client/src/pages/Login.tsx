import { zodResolver } from "@hookform/resolvers/zod";
import { Chrome, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import toast from "react-hot-toast";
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
    <PageWrapper className="min-h-[calc(100vh-64px)] bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto grid min-h-[calc(100vh-64px)] max-w-5xl items-center gap-8 px-4 py-10 lg:grid-cols-2">
        <section className="hidden rounded-2xl border border-slate-800 bg-slate-950 p-8 text-white dark:bg-slate-900 lg:block">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
              Supabase Authenticated Session
            </div>
            <h1 className="font-display text-3xl font-bold leading-tight">
              Pick up your interview loop right where you left off.
            </h1>
            <p className="text-sm leading-6 text-slate-400">
              Your answered sessions, topic mastery scores, spaced-repetition schedule, and hiring scorecards
              sync across devices.
            </p>
            <div className="space-y-3 border-t border-slate-800 pt-6 text-sm text-slate-300">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-3">
                <span>1. Resume &amp; Role Context</span>
                <span className="font-mono text-xs text-slate-400">PDF / Track</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-3">
                <span>2. Adaptive Probing Phases</span>
                <span className="font-mono text-xs text-slate-400">Intro → Pushback</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-3">
                <span>3. Hiring Committee Verdict</span>
                <span className="font-mono text-xs text-emerald-400">Hire / Lean / No</span>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Sign in to InterviewGPT
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Access your practice workspace, mock room, and analytics.
            </p>
          </div>

          <Button
            className="w-full"
            variant="outline"
            type="button"
            onClick={googleLogin}
            loading={oauthPending}
          >
            <Chrome className="h-4 w-4" />
            Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              or with email
            </span>
            <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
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
                className="text-sm font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400 dark:hover:text-blue-300"
                onClick={handlePasswordReset}
              >
                {resetPending ? "Sending reset link..." : "Forgot password?"}
              </button>
            </div>
            <Button type="submit" className="w-full" loading={loginMutation.isPending}>
              <Mail className="h-4 w-4" />
              Log in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            New to InterviewGPT?{" "}
            <Link
              className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
              to="/signup"
            >
              Create an account
            </Link>
          </p>
        </section>
      </div>
    </PageWrapper>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, Chrome } from "lucide-react";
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
    <PageWrapper className="min-h-[calc(100vh-64px)] bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto grid min-h-[calc(100vh-64px)] max-w-5xl items-center gap-8 px-4 py-10 lg:grid-cols-2">
        <section className="hidden rounded-2xl border border-slate-800 bg-slate-950 p-8 text-white dark:bg-slate-900 lg:block">
          <div className="space-y-6">
            <h1 className="font-display text-3xl font-bold leading-tight">
              Train with structured feedback, not generic praise.
            </h1>
            <p className="text-sm leading-6 text-slate-400">
              Create your workspace to practice annual curated problems, run timed resume mock interviews, and
              track real topic mastery.
            </p>
            <ul className="space-y-3 border-t border-slate-800 pt-6 text-sm text-slate-200">
              {[
                "100-point rubric breakdown per answer",
                "Friendly, Standard, and Ruthless interviewer modes",
                "Annual original question bank updates",
                "Exportable PDF & email hiring scorecards"
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Create your account
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Free access to daily questions and practice analytics.
            </p>
          </div>

          <Button
            className="w-full"
            variant="outline"
            type="button"
            onClick={googleSignup}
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
              placeholder="At least 8 characters"
              {...form.register("password")}
              error={form.formState.errors.password?.message}
            />
            <Button type="submit" className="w-full" loading={signupMutation.isPending}>
              Create free account
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <p className="mt-4 text-center text-xs leading-5 text-slate-600 dark:text-slate-400">
            By signing up, you agree to our{" "}
            <Link className="font-semibold text-blue-700 hover:underline dark:text-blue-400" to="/terms">
              Terms
            </Link>{" "}
            and{" "}
            <Link className="font-semibold text-blue-700 hover:underline dark:text-blue-400" to="/privacy">
              Privacy &amp; AI Processing Policy
            </Link>
            .
          </p>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Already have an account?{" "}
            <Link
              className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
              to="/login"
            >
              Log in
            </Link>
          </p>
        </section>
      </div>
    </PageWrapper>
  );
}

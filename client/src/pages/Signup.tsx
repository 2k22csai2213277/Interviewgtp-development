import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, AudioLines, CheckCircle2, Chrome } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import toast from "react-hot-toast";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { ThemeToggle } from "../components/ui/ThemeToggle";
import { PageWrapper } from "../components/layout/PageWrapper";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../lib/supabase";

const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 12 characters and include uppercase, lowercase, number, and symbol";

const schema = z.object({
  fullName: z.string().min(2, "Enter your name"),
  email: z.string().email("Enter a valid email"),
  password: z
    .string()
    .min(12, PASSWORD_POLICY_MESSAGE)
    .max(128, "Password must be at most 128 characters")
    .refine(
      (val) => /[a-z]/.test(val) && /[A-Z]/.test(val) && /[0-9]/.test(val) && /[^A-Za-z0-9]/.test(val),
      PASSWORD_POLICY_MESSAGE
    )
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
    <PageWrapper className="bg-surface text-ink">
      <div className="mx-auto grid min-h-[calc(100dvh-79px)] max-w-[1680px] gap-8 p-5 sm:p-6 lg:grid-cols-2 lg:gap-[5vw]">
        {/* Left: Full-bleed atmospheric mountain story panel */}
        <section className="summit-mountain-panel order-2 hidden flex-col justify-center px-[10%] pb-48 pt-16 lg:order-1 lg:flex">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">
              <AudioLines className="h-4 w-4" aria-hidden="true" />
              InterviewGPT
            </p>
            <h1 className="max-w-[9em] font-display text-[clamp(44px,4.65vw,76px)] font-semibold leading-[1.05] tracking-[-0.055em] text-ink">
              Structured feedback, <span className="summit-section-italic">not praise.</span>
            </h1>
            <ul className="space-y-2.5 text-[16px] text-muted">
              {[
                "100-point rubric breakdown per answer",
                "Friendly, Standard, and Ruthless interviewer modes",
                "Annual original question bank updates"
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="pt-2">
              <ThemeToggle compact />
            </div>
          </div>
        </section>

        {/* Right: Borderless minimal form column */}
        <section className="order-1 mx-auto w-full max-w-[424px] self-center py-8 lg:order-2 lg:mr-[5vw]">
          <div className="mb-6">
            <h2 className="font-display text-[28px] font-bold tracking-[-0.03em] text-ink">
              Create your account
            </h2>
            <p className="mt-1.5 text-[15px] text-muted">
              Free access to daily questions and practice analytics.
            </p>
          </div>

          <Button
            className="min-h-[46px] w-full text-[15px]"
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
              className="h-[46px]"
              {...form.register("fullName")}
              error={form.formState.errors.fullName?.message}
            />
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className="h-[46px]"
              {...form.register("email")}
              error={form.formState.errors.email?.message}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 12 characters"
              className="h-[46px]"
              {...form.register("password")}
              error={form.formState.errors.password?.message}
            />
            <Button
              type="submit"
              className="min-h-[46px] w-full text-[15px]"
              loading={signupMutation.isPending}
            >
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

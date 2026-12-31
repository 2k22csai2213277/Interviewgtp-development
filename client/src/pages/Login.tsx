import { zodResolver } from "@hookform/resolvers/zod";
import { AudioLines, Chrome, Mail } from "lucide-react";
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
    <PageWrapper className="bg-surface text-ink">
      <div className="mx-auto grid min-h-[calc(100dvh-79px)] max-w-[1680px] gap-8 p-5 sm:p-6 lg:grid-cols-2 lg:gap-[5vw]">
        {/* Left: Full-bleed atmospheric mountain story panel (exact reference) */}
        <section className="summit-mountain-panel order-2 hidden flex-col justify-center px-[10%] pb-48 pt-16 lg:order-1 lg:flex">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.11em] text-accent-text">
              <AudioLines className="h-4 w-4" aria-hidden="true" />
              InterviewGPT
            </p>
            <h1 className="max-w-[9em] font-display text-[clamp(44px,4.65vw,76px)] font-semibold leading-[1.05] tracking-[-0.055em] text-ink">
              Pick up where you <span className="summit-section-italic">left off.</span>
            </h1>
            <p className="max-w-[25em] text-[17px] leading-[1.64] text-muted">
              Revisit feedback from your last round, practice a new topic or start a conversation with Zara.
            </p>
            <div className="pt-2">
              <ThemeToggle compact />
            </div>
          </div>
        </section>

        {/* Right: Borderless minimal form column (exact reference) */}
        <section className="order-1 mx-auto w-full max-w-[424px] self-center py-8 lg:order-2 lg:mr-[5vw]">
          <div className="mb-6">
            <h2 className="font-display text-[28px] font-bold tracking-[-0.03em] text-ink">
              Sign in to InterviewGPT
            </h2>
            <p className="mt-1.5 text-[15px] text-muted">Welcome back. Sign in to continue practicing.</p>
          </div>

          <Button
            className="min-h-[46px] w-full text-[15px]"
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
              className="h-[46px]"
              {...form.register("email")}
              error={form.formState.errors.email?.message}
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="h-[46px]"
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
            <Button
              type="submit"
              className="min-h-[46px] w-full text-[15px]"
              loading={loginMutation.isPending}
            >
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

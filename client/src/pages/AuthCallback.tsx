import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import type { Session } from "@supabase/supabase-js";
import { PageWrapper } from "../components/layout/PageWrapper";
import { api } from "../services/api";
import { consumePostAuthRedirect } from "../lib/authRedirect";
import { clearLastActive, recordLastActive } from "../lib/sessionTimeout";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/authStore";
import type { Profile } from "../types";

const formatAuthCallbackError = (error: unknown): string => {
  const rawMessage = error instanceof Error ? error.message : String(error ?? "");
  if (/pkce|code verifier/i.test(rawMessage)) {
    return "Sign-in link expired or was opened in a different browser. Please try signing in again from this browser.";
  }
  return rawMessage || "Google login failed";
};

export default function AuthCallback() {
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const setProfile = useAuthStore((state) => state.setProfile);
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const finishOAuth = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));

        const providerError =
          searchParams.get("error_description") ||
          searchParams.get("error") ||
          hashParams.get("error_description") ||
          hashParams.get("error");
        if (providerError) {
          throw new Error(providerError);
        }

        // Check existing session first so we never re-exchange an already-consumed PKCE code.
        const { data: existingData } = await supabase.auth.getSession();
        let session: Session | null = existingData.session;

        if (!session?.access_token) {
          const code = searchParams.get("code");
          if (code) {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code);
            if (error) {
              const { data: retryData } = await supabase.auth.getSession();
              if (retryData.session?.access_token) {
                session = retryData.session;
              } else {
                throw error;
              }
            } else {
              session = data.session;
            }
          }
        }

        if (!session?.access_token) {
          throw new Error("Google did not return a valid Supabase session");
        }

        recordLastActive(Date.now(), true);
        setSession(session);
        const { data } = await api.get<{ profile: Profile }>("/api/auth/me");
        setProfile(data.profile);
        toast.success("Sign-in successful");
        void navigate(consumePostAuthRedirect("/dashboard"), { replace: true });
      } catch (error) {
        clearLastActive();
        toast.error(formatAuthCallbackError(error));
        void navigate("/login", { replace: true });
      }
    };

    void finishOAuth();
  }, [navigate, setProfile, setSession]);

  return (
    <PageWrapper className="min-h-[calc(100vh-64px)] bg-slate-50 dark:bg-slate-950">
      <div className="flex min-h-[calc(100vh-64px)] items-center justify-center px-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="mt-5 font-display text-xl font-bold text-slate-900 dark:text-white">
            Finishing sign-in
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Connecting your Supabase session to InterviewGPT.
          </p>
        </div>
      </div>
    </PageWrapper>
  );
}

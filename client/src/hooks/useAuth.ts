import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { api } from "../services/api";
import { supabase } from "../lib/supabase";
import { clearAllAnswerDrafts, clearAllVoiceDrafts } from "../lib/answerDrafts";
import { consumePostAuthRedirect } from "../lib/authRedirect";
import { clearLastActive, recordLastActive } from "../lib/sessionTimeout";
import { useAuthStore } from "../store/authStore";
import type { Profile } from "../types";
import type { Session } from "@supabase/supabase-js";

export const useAuth = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { session, profile, setSession, setProfile, setFirstTime, logout } = useAuthStore();

  const meQuery = useQuery({
    queryKey: ["auth", "me", {}],
    enabled: Boolean(session?.access_token),
    queryFn: async () => {
      const { data } = await api.get<{ profile: Profile }>("/api/auth/me", { showToast: false });
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      let resolvedProfile = data.profile;
      if (
        browserTz &&
        (!resolvedProfile.timezone || resolvedProfile.timezone === "UTC") &&
        browserTz !== "UTC"
      ) {
        try {
          const updated = await api.patch<{ profile: Profile }>(
            "/api/auth/me",
            { timezone: browserTz },
            { showToast: false }
          );
          resolvedProfile = updated.data.profile;
        } catch {
          // Non-fatal: keep loaded profile if timezone sync fails.
        }
      }
      setProfile(resolvedProfile);
      return resolvedProfile;
    },
    staleTime: 60_000,
    retry: 1
  });

  const finishAuth = async (nextSession: Session | null, firstTime = false, verificationMessage?: string) => {
    if (!nextSession?.access_token) {
      toast.success(verificationMessage ?? "Check your email to verify your account before signing in.");
      void navigate("/login", { replace: true });
      return;
    }

    recordLastActive(Date.now(), true);
    setSession(nextSession);
    setFirstTime(firstTime);
    void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    toast.success(firstTime ? "Welcome to InterviewGPT" : "Signed in");
    void navigate(consumePostAuthRedirect("/dashboard"), { replace: true });
  };

  const loginMutation = useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email.trim(),
        password: input.password
      });
      if (error || !data.session) {
        throw new Error(error?.message ?? "Invalid email or password");
      }
      return data.session;
    },
    onSuccess: (nextSession) => finishAuth(nextSession, false),
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to sign in");
    }
  });

  const signupMutation = useMutation({
    mutationFn: async (input: { email: string; password: string; fullName: string }) => {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;
      const { data, error } = await supabase.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          data: { full_name: input.fullName.trim() },
          emailRedirectTo: redirectTo
        }
      });
      if (error) {
        throw new Error(error.message ?? "Unable to create account");
      }
      return data.session;
    },
    onSuccess: (nextSession) =>
      finishAuth(
        nextSession,
        true,
        "Account created. Please check your inbox to confirm your email before logging in."
      ),
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to create account");
    }
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? useAuthStore.getState().session?.access_token;
      window.speechSynthesis?.cancel();
      clearAllAnswerDrafts();
      clearAllVoiceDrafts();
      clearLastActive();
      logout();
      queryClient.clear();
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      void navigate("/login", { replace: true });
      if (token) {
        void api
          .post("/api/auth/logout", undefined, {
            showToast: false,
            headers: { Authorization: `Bearer ${token}` }
          })
          .catch(() => undefined);
      }
    }
  });

  return {
    session,
    profile,
    isAuthenticated: Boolean(session?.access_token),
    meQuery,
    loginMutation,
    signupMutation,
    logoutMutation
  };
};

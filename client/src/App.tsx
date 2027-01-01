import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { Navbar } from "./components/layout/Navbar";
import { AppShellLayout } from "./components/layout/AppShell";
import { ConsentBanner } from "./components/layout/ConsentBanner";
import { useAuthStore } from "./store/authStore";
import { useThemeStore } from "./store/themeStore";
import { clearLastActive, getLastActiveAt, isSessionTimedOut, recordLastActive } from "./lib/sessionTimeout";
import { consumePostAuthRedirect } from "./lib/authRedirect";
import { AUTH_STORAGE_KEY, supabase } from "./lib/supabase";
import { api } from "./services/api";
import type { Profile } from "./types";

const Landing = lazy(() => import("./pages/Landing"));
const Features = lazy(() => import("./pages/Features"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const Faq = lazy(() => import("./pages/Faq"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const QuestionDetail = lazy(() => import("./components/questions/QuestionDetail"));
const QuestionBank = lazy(() => import("./pages/QuestionBank"));
const Session = lazy(() => import("./pages/Session"));
const SessionResults = lazy(() => import("./pages/SessionResults"));
const Analytics = lazy(() => import("./pages/Analytics"));
const InterviewHistory = lazy(() => import("./pages/InterviewHistory"));
const SkillAssessment = lazy(() => import("./pages/SkillAssessment"));
const MockInterview = lazy(() => import("./pages/MockInterview"));
const VoiceSession = lazy(() => import("./pages/VoiceSession"));
const CompanyPacks = lazy(() => import("./pages/CompanyPacks"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Settings = lazy(() => import("./pages/Settings"));
const Pricing = lazy(() => import("./pages/Pricing"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Refund = lazy(() => import("./pages/Refund"));
const AdminGuard = lazy(() =>
  import("./components/admin/AdminGuard").then((m) => ({ default: m.AdminGuard }))
);
const AdminShellLayout = lazy(() =>
  import("./components/admin/AdminShellLayout").then((m) => ({ default: m.AdminShellLayout }))
);
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminSecurity = lazy(() => import("./pages/admin/AdminSecurity"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminSubscriptions = lazy(() => import("./pages/admin/AdminSubscriptions"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminAi = lazy(() => import("./pages/admin/AdminAi"));
const AdminFeatures = lazy(() => import("./pages/admin/AdminFeatures"));
const AdminQuestions = lazy(() => import("./pages/admin/AdminQuestions"));
const AdminInterviews = lazy(() => import("./pages/admin/AdminInterviews"));
const AdminLeaderboard = lazy(() => import("./pages/admin/AdminLeaderboard"));
const AdminSystemHealth = lazy(() => import("./pages/admin/AdminSystemHealth"));
const NotFound = lazy(() => import("./pages/NotFound"));

const RouteFallback = () => (
  <div className="flex min-h-[calc(100vh-78px)] items-center justify-center bg-canvas">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-border-default border-t-blue-600 dark:border-t-blue-300" />
  </div>
);

const ProtectedRoute = ({ children, ready }: { children: ReactNode; ready: boolean }) => {
  const session = useAuthStore((state) => state.session);
  if (!ready) {
    return (
      <div className="flex min-h-[calc(100vh-78px)] items-center justify-center bg-canvas">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-border-default border-t-blue-600 dark:border-t-blue-300" />
      </div>
    );
  }
  if (!session?.access_token) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const hasAuthCallbackParams = (search: string): boolean => {
  const hash = typeof window !== "undefined" ? window.location.hash : "";
  if (/access_token|type=recovery|error/.test(hash)) return true;
  return new URLSearchParams(search).has("code");
};

const RedirectIfAuthenticated = ({ children, ready }: { children: ReactNode; ready: boolean }) => {
  const location = useLocation();
  const session = useAuthStore((state) => state.session);
  if (ready && session?.access_token && !hasAuthCallbackParams(location.search)) {
    return <Navigate to={consumePostAuthRedirect("/dashboard")} replace />;
  }
  return <>{children}</>;
};

const AppShell = ({ children, ready }: { children: ReactNode; ready: boolean }) => (
  <ProtectedRoute ready={ready}>
    <AppShellLayout>{children}</AppShellLayout>
  </ProtectedRoute>
);

const PUBLIC_PATHS = new Set([
  "/",
  "/features",
  "/about",
  "/contact",
  "/faq",
  "/auth/callback",
  "/login",
  "/signup",
  "/terms",
  "/privacy",
  "/refund"
]);

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setSession = useAuthStore((state) => state.setSession);
  const setProfile = useAuthStore((state) => state.setProfile);
  const logout = useAuthStore((state) => state.logout);
  const syncSystemTheme = useThemeStore((state) => state.syncSystemTheme);
  const [authReady, setAuthReady] = useState(false);
  const lastProfileTokenRef = useRef<string | null>(null);
  const timeoutHandledRef = useRef(false);

  const expireTimedOutSession = useCallback(async () => {
    if (timeoutHandledRef.current) return;
    timeoutHandledRef.current = true;
    lastProfileTokenRef.current = null;
    clearLastActive();
    logout();
    queryClient.clear();
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    toast.error("Your session timed out due to inactivity. Please sign in again.", {
      id: "session-timeout"
    });
  }, [logout, queryClient]);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return undefined;
    const onChange = () => syncSystemTheme();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [syncSystemTheme]);

  useEffect(() => {
    const hash = window.location.hash;
    const searchParams = new URLSearchParams(location.search);
    if (location.pathname !== "/auth/callback") {
      if (/access_token|error/.test(hash)) {
        void navigate(`/auth/callback${hash}`, { replace: true });
      } else if (searchParams.has("code")) {
        void navigate(`/auth/callback${location.search}`, { replace: true });
      }
    }
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    let active = true;

    const loadProfile = (accessToken?: string) => {
      if (!accessToken || lastProfileTokenRef.current === accessToken) return;
      lastProfileTokenRef.current = accessToken;
      void queryClient
        .fetchQuery({
          queryKey: ["auth", "me", {}],
          staleTime: 60_000,
          queryFn: async () => {
            const { data } = await api.get<{ profile: Profile }>("/api/auth/me", { showToast: false });
            return data.profile;
          }
        })
        .then((profile) => {
          if (active) setProfile(profile);
        })
        .catch(() => {
          if (lastProfileTokenRef.current === accessToken) {
            lastProfileTokenRef.current = null;
          }
        });
    };

    const bootstrapAuth = async () => {
      let hadStoredToken = false;
      try {
        const rawStored = window.localStorage.getItem(AUTH_STORAGE_KEY);
        hadStoredToken = Boolean(
          rawStored && (JSON.parse(rawStored) as { access_token?: string })?.access_token
        );
      } catch {
        hadStoredToken = false;
      }

      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        let currentSession = data.session;

        if (
          currentSession?.expires_at &&
          currentSession.expires_at * 1000 - Date.now() < 30_000 &&
          currentSession.refresh_token
        ) {
          const refreshed = await supabase.auth.refreshSession().catch(() => null);
          if (refreshed?.data.session?.access_token) {
            currentSession = refreshed.data.session;
          }
        }

        if (!active) return;
        if (currentSession?.access_token) {
          if (isSessionTimedOut()) {
            await expireTimedOutSession();
          } else {
            timeoutHandledRef.current = false;
            if (getLastActiveAt() === null) {
              recordLastActive(Date.now(), true);
            }
            setSession(currentSession);
            loadProfile(currentSession.access_token);
          }
        } else if (hadStoredToken) {
          clearLastActive();
          logout();
          toast.error("Your session expired. Please sign in again.", { id: "session-expired" });
        } else {
          clearLastActive();
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };

    void bootstrapAuth();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        lastProfileTokenRef.current = null;
        clearLastActive();
        logout();
        return;
      }
      if (
        (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") &&
        session?.access_token
      ) {
        if ((event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") && isSessionTimedOut()) {
          void expireTimedOutSession();
          return;
        }
        if (event === "SIGNED_IN") {
          timeoutHandledRef.current = false;
          recordLastActive(Date.now(), true);
        }
        setSession(session);
        loadProfile(session.access_token);
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [expireTimedOutSession, logout, queryClient, setProfile, setSession]);

  const isAuthenticated = useAuthStore((state) => Boolean(state.session?.access_token));

  useEffect(() => {
    if (!isAuthenticated) return undefined;

    timeoutHandledRef.current = false;
    const checkTimeout = () => {
      if (isSessionTimedOut()) {
        void expireTimedOutSession();
        return true;
      }
      return false;
    };

    const handleActivity = () => {
      if (checkTimeout()) return;
      recordLastActive();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkTimeout();
      }
    };

    const activityEvents: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "scroll", "touchstart"];
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }
    window.addEventListener("focus", checkTimeout);
    document.addEventListener("visibilitychange", handleVisibility);
    const intervalId = window.setInterval(checkTimeout, 60_000);

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, handleActivity);
      }
      window.removeEventListener("focus", checkTimeout);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [expireTimedOutSession, isAuthenticated]);

  const showPublicNavbar =
    PUBLIC_PATHS.has(location.pathname) || (location.pathname === "/pricing" && !isAuthenticated);

  return (
    <>
      {showPublicNavbar ? <Navbar /> : null}
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location}>
          <Route path="/" element={<Landing />} />
          <Route path="/features" element={<Features />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route
            path="/login"
            element={
              <RedirectIfAuthenticated ready={authReady}>
                <Login />
              </RedirectIfAuthenticated>
            }
          />
          <Route
            path="/signup"
            element={
              <RedirectIfAuthenticated ready={authReady}>
                <Signup />
              </RedirectIfAuthenticated>
            }
          />
          <Route
            path="/pricing"
            element={
              isAuthenticated ? (
                <AppShell ready={authReady}>
                  <Pricing />
                </AppShell>
              ) : (
                <Pricing />
              )
            }
          />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/refund" element={<Refund />} />
          <Route
            path="/dashboard"
            element={
              <AppShell ready={authReady}>
                <Dashboard />
              </AppShell>
            }
          />
          <Route
            path="/questions/:id"
            element={
              <AppShell ready={authReady}>
                <QuestionDetail />
              </AppShell>
            }
          />
          <Route
            path="/questions"
            element={
              <AppShell ready={authReady}>
                <QuestionBank />
              </AppShell>
            }
          />
          <Route
            path="/session/:id"
            element={
              <AppShell ready={authReady}>
                <Session />
              </AppShell>
            }
          />
          <Route
            path="/sessions/:id/results"
            element={
              <AppShell ready={authReady}>
                <SessionResults />
              </AppShell>
            }
          />
          <Route
            path="/history"
            element={
              <AppShell ready={authReady}>
                <InterviewHistory />
              </AppShell>
            }
          />
          <Route
            path="/skills"
            element={
              <AppShell ready={authReady}>
                <SkillAssessment />
              </AppShell>
            }
          />
          <Route
            path="/analytics"
            element={
              <AppShell ready={authReady}>
                <Analytics />
              </AppShell>
            }
          />
          <Route
            path="/mock"
            element={
              <AppShell ready={authReady}>
                <MockInterview />
              </AppShell>
            }
          />
          <Route
            path="/voice"
            element={
              <AppShell ready={authReady}>
                <VoiceSession />
              </AppShell>
            }
          />
          <Route
            path="/company-packs"
            element={
              <AppShell ready={authReady}>
                <CompanyPacks />
              </AppShell>
            }
          />
          <Route
            path="/leaderboard"
            element={
              <AppShell ready={authReady}>
                <Leaderboard />
              </AppShell>
            }
          />
          <Route
            path="/settings"
            element={
              <AppShell ready={authReady}>
                <Settings />
              </AppShell>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminOverview />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/dashboard"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminDashboard />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/users"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminUsers />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/subscriptions"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminSubscriptions />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/payments"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminPayments />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/ai"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminAi />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/features"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminFeatures />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/questions"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminQuestions />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/interviews"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminInterviews />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/leaderboard"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminLeaderboard />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/system-health"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminSystemHealth />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/security"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminSecurity />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <AdminGuard ready={authReady}>
                <AdminShellLayout>
                  <AdminAuditLogs />
                </AdminShellLayout>
              </AdminGuard>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <ConsentBanner />
    </>
  );
}

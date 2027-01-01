import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { adminService, type AdminMe } from "../../services/admin";
import { savePostAuthRedirect } from "../../lib/authRedirect";
import { supabase } from "../../lib/supabase";
import { useAuthStore } from "../../store/authStore";
import { Button, buttonStyles } from "../ui/Button";
import { Card, CardContent } from "../ui/Card";
import { Input } from "../ui/Input";

const AdminContext = createContext<AdminMe | null>(null);

export const useAdminContext = (): AdminMe => {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdminContext must be used inside AdminGuard");
  }
  return ctx;
};

interface AdminMfaGateProps {
  admin: AdminMe;
  onVerified: () => Promise<void>;
}

const AdminMfaGate = ({ admin, onVerified }: AdminMfaGateProps) => {
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrEnrollTotp = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data: listed, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const verified = listed?.totp?.find((f) => f.status === "verified");
      if (verified) {
        setFactorId(verified.id);
        setQrCode(null);
        setSecret(null);
        return;
      }

      const { data: enrolled, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "InterviewGPT Admin"
      });
      if (enrollErr || !enrolled) throw enrollErr ?? new Error("Unable to enroll TOTP factor");

      setFactorId(enrolled.id);
      setQrCode(enrolled.totp.qr_code ?? null);
      setSecret(enrolled.totp.secret ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start MFA verification");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!factorId || code.trim().length < 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
      if (chErr || !challenge) throw chErr ?? new Error("Unable to create MFA challenge");

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim()
      });
      if (verErr) throw verErr;

      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session) {
        useAuthStore.getState().setSession(refreshed.session);
      }
      toast.success("MFA verified. Admin access unlocked.");
      await onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-md rounded-2xl border-border-default bg-surface shadow-elevated">
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-xl font-bold text-ink">Admin MFA Required</h1>
              <p className="text-xs text-muted">{admin.email}</p>
            </div>
          </div>

          <p className="text-sm leading-6 text-muted">
            Your administrator account requires multi-factor authentication (<strong>AAL2</strong>) before
            accessing security controls or audit logs.
          </p>

          {!factorId ? (
            <Button type="button" className="w-full" loading={busy} onClick={() => void loadOrEnrollTotp()}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Continue with Authenticator App
            </Button>
          ) : (
            <form className="space-y-4" onSubmit={(e) => void handleVerify(e)}>
              {qrCode ? (
                <div className="space-y-2 rounded-xl border border-border-default bg-surface-muted p-4 text-center">
                  <p className="text-xs font-medium text-ink">
                    Scan this QR code in Google Authenticator, 1Password, or Authy:
                  </p>
                  <img
                    src={qrCode}
                    alt="TOTP authenticator QR code"
                    className="mx-auto h-40 w-40 rounded-lg bg-white p-2"
                  />
                  {secret ? (
                    <p className="break-all font-mono text-[11px] text-subtle">Manual key: {secret}</p>
                  ) : null}
                </div>
              ) : null}

              <Input
                label="6-digit verification code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                error={error ?? undefined}
              />

              <Button type="submit" className="w-full" loading={busy}>
                Verify &amp; Unlock Admin
              </Button>
            </form>
          )}

          {error && !factorId ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-danger dark:bg-[#3C1B21]">
              {error}
            </p>
          ) : null}

          <div className="border-t border-border-default pt-4 text-center">
            <Link to="/dashboard" className="text-sm font-medium text-accent-text hover:underline">
              ← Return to workspace
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export const AdminGuard = ({ children, ready }: { children: ReactNode; ready: boolean }) => {
  const location = useLocation();
  const session = useAuthStore((state) => state.session);
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ["admin", "me", session?.access_token ?? "none"],
    queryFn: adminService.me,
    enabled: Boolean(ready && session?.access_token),
    retry: false,
    staleTime: 30_000
  });

  if (!ready || (session?.access_token && meQuery.isLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-7 w-7 animate-spin text-accent-text" aria-label="Verifying admin access" />
      </div>
    );
  }

  if (!session?.access_token) {
    savePostAuthRedirect(`${location.pathname}${location.search}`);
    return <Navigate to="/login" replace />;
  }

  if (meQuery.isError || !meQuery.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
        <Card className="w-full max-w-md rounded-2xl border-border-default bg-surface shadow-elevated">
          <CardContent className="space-y-4 p-8 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-danger dark:bg-[#3C1B21]">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="font-display text-xl font-bold text-ink">Access denied</h1>
            <p className="text-sm text-muted">
              Your account does not have active administrator permissions for InterviewGPT.
            </p>
            <Link
              to="/dashboard"
              className={buttonStyles({ variant: "primary", size: "md", className: "w-full" })}
            >
              Return to dashboard
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const admin = meQuery.data;

  if (admin.requireMfa && !admin.mfaVerified) {
    return (
      <AdminMfaGate
        admin={admin}
        onVerified={async () => {
          await queryClient.invalidateQueries({ queryKey: ["admin"] });
        }}
      />
    );
  }

  return <AdminContext.Provider value={admin}>{children}</AdminContext.Provider>;
};

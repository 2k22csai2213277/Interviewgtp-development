import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  Download,
  ExternalLink,
  MailCheck,
  RotateCcw,
  Save,
  Trash2,
  Trophy
} from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { z } from "zod";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { Card, CardContent } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { ToggleSwitch } from "../components/ui/ToggleSwitch";
import { useAuth } from "../hooks/useAuth";
import { api } from "../services/api";
import { supabase } from "../lib/supabase";
import { clearAllAnswerDrafts, clearAllVoiceDrafts } from "../lib/answerDrafts";
import { getLeaderboardDisplayNameError, normalizeLeaderboardDisplayName } from "../lib/leaderboardPrivacy";
import { useAuthStore } from "../store/authStore";
import type { Profile } from "../types";

const schema = z
  .object({
    fullName: z.string().trim().max(120),
    targetRole: z.string().trim().max(120).optional(),
    targetCompanies: z.string().trim().max(500).optional(),
    mockReportEmailsEnabled: z.boolean(),
    spacedRepetitionRemindersEnabled: z.boolean(),
    leaderboardOptIn: z.boolean(),
    leaderboardDisplayName: z.string().max(64)
  })
  .superRefine((values, ctx) => {
    const errorMessage = getLeaderboardDisplayNameError(
      values.leaderboardDisplayName,
      values.leaderboardOptIn
    );
    if (errorMessage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["leaderboardDisplayName"],
        message: errorMessage
      });
    }
  });

type FormValues = z.infer<typeof schema>;

const toFormValues = (profile: Profile | null | undefined): FormValues => ({
  fullName: profile?.full_name ?? "",
  targetRole: profile?.target_role ?? "",
  targetCompanies: (profile?.target_companies ?? []).join(", "),
  mockReportEmailsEnabled: profile?.mock_report_emails_enabled ?? true,
  spacedRepetitionRemindersEnabled: profile?.spaced_repetition_reminders_enabled ?? false,
  leaderboardOptIn: Boolean(profile?.leaderboard_opt_in),
  leaderboardDisplayName: profile?.leaderboard_display_name ?? ""
});

export default function Settings() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setProfile = useAuthStore((state) => state.setProfile);
  const logout = useAuthStore((state) => state.logout);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const cancelRazor = useMutation({
    mutationFn: () => api.post("/api/razorpay/cancel"),
    onSuccess: () => {
      setCancelRequested(true);
      toast.success("Renewal cancellation requested.");
    }
  });
  const [portalError, setPortalError] = useState<string | null>(null);
  const isPro = profile?.plan === "pro";

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toFormValues(profile)
  });

  useEffect(() => {
    if (!form.formState.isDirty) {
      form.reset(toFormValues(profile));
    }
  }, [form, profile]);

  const isDirty = form.formState.isDirty;
  const leaderboardOptInValue = form.watch("leaderboardOptIn");
  const leaderboardDisplayNameValue = form.watch("leaderboardDisplayName");
  const previewLeaderboardName =
    leaderboardOptInValue && normalizeLeaderboardDisplayName(leaderboardDisplayNameValue)
      ? normalizeLeaderboardDisplayName(leaderboardDisplayNameValue)
      : "Anonymous candidate";

  const saveMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const targetCompanies = values.targetCompanies
        ? values.targetCompanies
            .split(",")
            .map((company) => company.trim())
            .filter(Boolean)
        : [];
      const payload: Record<string, unknown> = {
        fullName: values.fullName,
        targetRole: values.targetRole || null,
        targetCompanies,
        mockReportEmailsEnabled: values.mockReportEmailsEnabled,
        spacedRepetitionRemindersEnabled: values.spacedRepetitionRemindersEnabled
      };
      const dirtyFields = form.formState.dirtyFields;
      if (dirtyFields.leaderboardOptIn || dirtyFields.leaderboardDisplayName) {
        const normalizedDisplayName = normalizeLeaderboardDisplayName(values.leaderboardDisplayName);
        payload.leaderboardOptIn = values.leaderboardOptIn;
        payload.leaderboardDisplayName = normalizedDisplayName || null;
      }
      const { data } = await api.patch<{ profile: Profile }>("/api/auth/me", payload);
      return data.profile;
    },
    onSuccess: (updatedProfile) => {
      setProfile(updatedProfile);
      form.reset(toFormValues(updatedProfile));
      void queryClient.invalidateQueries({ queryKey: ["auth", "me", {}] });
      void queryClient.invalidateQueries({ queryKey: ["analytics", "leaderboard"] });
      toast.success("Settings saved");
    }
  });

  const deleteAccountMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.delete<{ status?: string }>("/api/auth/me");
      await supabase.auth.signOut().catch(() => undefined);
      return data;
    },
    onSuccess: () => {
      setConfirmDeleteOpen(false);
      clearAllAnswerDrafts();
      clearAllVoiceDrafts();
      queryClient.clear();
      logout();
      toast.success("Account deletion in progress. Your billing and data are being removed.");
      void navigate("/", { replace: true });
    }
  });

  const openBillingPortal = async () => {
    setPortalError(null);
    setOpeningPortal(true);
    try {
      const { data } = await api.get<{ url?: string }>("/api/stripe/portal");
      const url = typeof data?.url === "string" ? data.url.trim() : "";
      if (!url || (!url.startsWith("https://") && !url.startsWith("http://"))) {
        throw new Error("Missing portal URL");
      }
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) {
        window.location.assign(url);
      }
    } catch {
      const msg = "Unable to open the billing portal right now. Please try again or contact support.";
      setPortalError(msg);
      toast.error(msg);
    } finally {
      setOpeningPortal(false);
    }
  };

  const exportUserData = async () => {
    setExporting(true);
    try {
      const { data } = await api.get<Record<string, unknown>>("/api/auth/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "interviewgpt-data-export.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Data export ready");
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageWrapper className="bg-canvas">
      <PageContainer className="max-w-3xl space-y-6">
        <PageHeader
          title="Settings"
          description="Profile and interview targeting preferences."
          actions={
            <span
              role="status"
              aria-live="polite"
              className={
                isDirty
                  ? "inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
                  : "inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
              }
            >
              {isDirty ? (
                <>
                  <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Unsaved changes
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </>
              )}
            </span>
          }
        />

        <Card>
          <CardContent>
            <form className="space-y-5" onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}>
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Full name"
                  {...form.register("fullName")}
                  error={form.formState.errors.fullName?.message}
                />
                <Input label="Email" value={profile?.email ?? ""} disabled />
                <Input
                  label="Target role"
                  placeholder="Software Engineer"
                  {...form.register("targetRole")}
                  error={form.formState.errors.targetRole?.message}
                />
                <Input
                  label="Target companies"
                  placeholder="Google, Stripe, Meta"
                  {...form.register("targetCompanies")}
                  error={form.formState.errors.targetCompanies?.message}
                />
              </div>

              <div className="space-y-3 pt-1">
                <h2 className="text-sm font-semibold text-ink">Notifications &amp; emails</h2>
                <Controller
                  name="mockReportEmailsEnabled"
                  control={form.control}
                  render={({ field }) => (
                    <ToggleSwitch
                      name={field.name}
                      ref={field.ref}
                      checked={field.value}
                      onChange={(event) => field.onChange(event.target.checked)}
                      onBlur={field.onBlur}
                      icon={<MailCheck className="h-5 w-5" aria-hidden="true" />}
                      label="Email mock interview reports"
                      description={`Send the final hiring scorecard to ${profile?.email ?? "your account email"} when a mock session ends.`}
                    />
                  )}
                />

                <Controller
                  name="spacedRepetitionRemindersEnabled"
                  control={form.control}
                  render={({ field }) => (
                    <ToggleSwitch
                      name={field.name}
                      ref={field.ref}
                      checked={field.value}
                      onChange={(event) => field.onChange(event.target.checked)}
                      onBlur={field.onBlur}
                      icon={<Bell className="h-5 w-5" aria-hidden="true" />}
                      label="Topic review reminders"
                      description="Receive email and dashboard reminders when your weakest topics come due for review."
                    />
                  )}
                />
              </div>

              <div className="space-y-3 border-t border-border-default pt-4">
                <h2 className="text-sm font-semibold text-ink">Weekly leaderboard privacy</h2>
                <Controller
                  name="leaderboardOptIn"
                  control={form.control}
                  render={({ field }) => (
                    <ToggleSwitch
                      name={field.name}
                      ref={field.ref}
                      checked={field.value}
                      onChange={(event) => field.onChange(event.target.checked)}
                      onBlur={field.onBlur}
                      icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
                      label="Show my display name on the weekly leaderboard"
                      description="Off by default. When disabled, you appear as Anonymous candidate. Your real name and email are never shown."
                    />
                  )}
                />
                <Input
                  label="Leaderboard display name"
                  placeholder="e.g. ByteBuilder"
                  maxLength={64}
                  {...form.register("leaderboardDisplayName")}
                  error={form.formState.errors.leaderboardDisplayName?.message}
                />
                <p className="text-xs text-muted">
                  2–32 characters. No email addresses or reserved words (admin, support, staff, moderator,
                  InterviewGPT). Preview:{" "}
                  <span className="font-semibold text-ink">{previewLeaderboardName}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="submit"
                    className="min-h-[44px]"
                    disabled={!isDirty}
                    loading={saveMutation.isPending}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save settings
                  </Button>
                  {isDirty ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-[44px]"
                      onClick={() => form.reset(toFormValues(profile))}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Reset
                    </Button>
                  ) : null}
                </div>
                <span className="text-xs text-muted">
                  {saveMutation.isPending
                    ? "Saving changes..."
                    : isDirty
                      ? "You have unsaved changes."
                      : "All changes saved."}
                </span>
              </div>
            </form>
          </CardContent>
        </Card>

        {isPro || profile?.razorpay_subscription_id ? (
          <Card>
            <CardContent className="space-y-4">
              {profile?.billing_past_due ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                >
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>
                    Your last subscription payment failed. Please update your payment method in the billing
                    portal to avoid losing Pro access.
                  </p>
                </div>
              ) : null}
              <div>
                <h2 className="font-display text-lg font-bold text-ink">Subscription &amp; billing</h2>
                <p className="mt-1 text-sm text-muted">
                  {profile?.paid_until
                    ? "Paid through " + new Date(profile.paid_until).toLocaleDateString()
                    : "Manage your Pro subscription, payment method, invoices, or cancellation in the Stripe billing portal."}
                </p>
              </div>
              {profile?.razorpay_subscription_id ? (
                <Button
                  type="button"
                  variant="outline"
                  loading={cancelRazor.isPending}
                  disabled={cancelRequested}
                  onClick={() => {
                    if (window.confirm("Stop Razorpay renewals? You will keep access for the paid period."))
                      cancelRazor.mutate();
                  }}
                >
                  {cancelRequested ? "Cancellation requested" : "Cancel Razorpay renewal"}
                </Button>
              ) : (
                !profile?.paid_until && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px]"
                      loading={openingPortal}
                      onClick={() => void openBillingPortal()}
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      Manage billing
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )
              )}
              {portalError ? (
                <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                  {portalError}
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardContent className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">Data &amp; account privacy</h2>
              <p className="mt-1 text-sm text-muted">
                Download a portable JSON copy of your profile, sessions, evaluations, and resumes, or
                permanently delete your account.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                loading={exporting}
                onClick={() => void exportUserData()}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export my data
              </Button>
              <Button
                type="button"
                variant="danger"
                className="min-h-[44px]"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete account
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageContainer>

      <Modal
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Delete your account?"
      >
        <p className="text-sm leading-6 text-muted">
          This permanently deletes your profile, practice sessions, evaluations, uploaded resumes, and active
          billing subscription. This action cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setConfirmDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={deleteAccountMutation.isPending}
            onClick={() => deleteAccountMutation.mutate()}
          >
            Confirm delete account
          </Button>
        </div>
      </Modal>
    </PageWrapper>
  );
}

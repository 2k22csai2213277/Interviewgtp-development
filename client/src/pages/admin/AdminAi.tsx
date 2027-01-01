import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertOctagon, Cpu, DollarSign, ShieldAlert, Zap } from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminMetricCard,
  AdminPageHeader,
  AdminPendingBanner,
  AdminReasonModal
} from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Skeleton } from "../../components/ui/Skeleton";
import { adminService } from "../../services/admin";

export default function AdminAi() {
  const queryClient = useQueryClient();
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [aiEmergencyStop, setAiEmergencyStop] = useState(false);
  const [groqEnabled, setGroqEnabled] = useState(true);
  const [geminiEnabled, setGeminiEnabled] = useState(true);
  const [openaiFallbackEnabled, setOpenaiFallbackEnabled] = useState(true);
  const [dailyBudget, setDailyBudget] = useState("25");
  const [monthlyBudget, setMonthlyBudget] = useState("300");
  const [pendingAction, setPendingAction] = useState<{
    title: string;
    description: string;
    variant: "primary" | "danger";
    payload: {
      aiEmergencyStop?: boolean;
      groqEnabled?: boolean;
      geminiEnabled?: boolean;
      openaiFallbackEnabled?: boolean;
      dailyAiBudgetUsd?: number;
      monthlyAiBudgetUsd?: number;
    };
  } | null>(null);

  const usageQuery = useQuery({
    queryKey: ["admin", "ai", "usage", range],
    queryFn: () => adminService.aiUsage(range),
    staleTime: 20_000
  });

  const settingsQuery = useQuery({
    queryKey: ["admin", "ai", "settings"],
    queryFn: () => adminService.aiSettings(),
    staleTime: 15_000
  });

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setAiEmergencyStop(s.aiEmergencyStop);
    setGroqEnabled(s.groqEnabled);
    setGeminiEnabled(s.geminiEnabled);
    setOpenaiFallbackEnabled(s.openaiFallbackEnabled);
    setDailyBudget(String(s.dailyAiBudgetUsd));
    setMonthlyBudget(String(s.monthlyAiBudgetUsd));
  }, [settingsQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (v: {
      aiEmergencyStop?: boolean;
      groqEnabled?: boolean;
      geminiEnabled?: boolean;
      openaiFallbackEnabled?: boolean;
      dailyAiBudgetUsd?: number;
      monthlyAiBudgetUsd?: number;
      reason: string;
    }) => adminService.updateAiSettings(v),
    onSuccess: async () => {
      toast.success("AI settings updated and audited.");
      setPendingAction(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "ai"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    }
  });

  const usage = usageQuery.data;
  const settings = settingsQuery.data;
  const telemetryPending = Boolean(usage && !usage.available);
  const settingsUsingDefaults = settings?.source === "defaults";

  const parsedDaily = Number(dailyBudget);
  const parsedMonthly = Number(monthlyBudget);
  const dailySpendRatio =
    usage?.available && parsedMonthly > 0
      ? Math.round(((usage.estimatedCostUsd ?? 0) / parsedMonthly) * 100)
      : null;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI Management"
        description="Monitor Groq, Gemini and OpenAI usage, latency, fallback frequency, budget thresholds, and emergency kill switches. API keys are never exposed."
        actions={
          <select
            aria-label="AI usage range"
            value={range}
            onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
            className="h-9 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
        }
      />

      {telemetryPending || settingsUsingDefaults ? <AdminPendingBanner migration="021" /> : null}

      {settings?.aiEmergencyStop ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-danger dark:border-red-900 dark:bg-[#3C1B21] dark:text-[#FF989B]">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Emergency AI Stop is ACTIVE.</strong> All Groq, Gemini and OpenAI requests are currently
            halted across the API.
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminMetricCard
          label="AI Requests"
          value={usage?.available ? (usage.totalRequests ?? 0) : "Pending 021"}
          hint={
            usage?.available
              ? `Groq: ${usage.groqRequests ?? 0} \u00b7 Gemini: ${usage.geminiRequests ?? 0} · OpenAI: ${usage.openaiRequests ?? 0}`
              : "Requires ai_usage_events"
          }
          icon={Cpu}
          tone="indigo"
        />
        <AdminMetricCard
          label="Tokens Used"
          value={usage?.available ? (usage.totalTokens ?? 0).toLocaleString() : "Pending 021"}
          hint={
            usage?.available ? `Fallback calls: ${usage.fallbackRequests ?? 0}` : "Requires migration 021"
          }
          icon={Zap}
          tone="emerald"
        />
        <AdminMetricCard
          label="Estimated Cost"
          value={usage?.available ? `$${(usage.estimatedCostUsd ?? 0).toFixed(4)}` : "Pending 021"}
          hint={
            dailySpendRatio !== null
              ? `${dailySpendRatio}% of monthly budget warning`
              : `Budget: $${settings?.monthlyAiBudgetUsd ?? 300}/mo`
          }
          icon={DollarSign}
          tone={dailySpendRatio !== null && dailySpendRatio >= 80 ? "amber" : "indigo"}
        />
        <AdminMetricCard
          label="Latency & Errors"
          value={usage?.available ? `${usage.avgLatencyMs ?? 0} ms` : "Pending 021"}
          hint={usage?.available ? `${usage.failedRequests ?? 0} failed requests` : "Requires migration 021"}
          icon={Activity}
          tone={(usage?.failedRequests ?? 0) > 0 ? "red" : "emerald"}
        />
      </div>

      {settingsQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : settings ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border-default bg-surface shadow-card">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-ink">Provider Health & Config</h2>
                <Badge tone={settings.source === "database" ? "emerald" : "amber"}>
                  {settings.source === "database" ? "DB backed" : "Default config"}
                </Badge>
              </div>
              <div className="divide-y divide-border-default rounded-xl border border-border-default">
                <div className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-ink">Groq (primary)</p>
                    <p className="text-xs text-muted">
                      GPT-OSS 20B for live turns, 120B for grading and questions
                    </p>
                  </div>
                  <Badge tone={settings.providers.groqConfigured ? "emerald" : "red"}>
                    {settings.providers.groqConfigured ? "Key present" : "Missing key"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-ink">Gemini (fallback)</p>
                    <p className="font-mono text-xs text-muted">
                      {settings.providers.geminiModel}{" "}
                      {settings.providers.geminiCandidateAccess ? "" : "(public generation only)"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={settings.providers.geminiConfigured ? "emerald" : "red"}>
                      {settings.providers.geminiConfigured ? "Key present" : "Missing key"}
                    </Badge>
                    <Badge tone={settings.providers.geminiCircuitState === "closed" ? "emerald" : "amber"}>
                      Circuit: {settings.providers.geminiCircuitState}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-ink">OpenAI (Fallback)</p>
                    <p className="font-mono text-xs text-muted">{settings.providers.openaiModel}</p>
                  </div>
                  <Badge tone={settings.providers.openaiConfigured ? "emerald" : "gray"}>
                    {settings.providers.openaiConfigured ? "Key present" : "Not configured"}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-[#3C1B21]/40">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-danger">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    Emergency AI Stop
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Immediately blocks live AI generation and evaluation requests.
                  </p>
                </div>
                <Button
                  type="button"
                  variant={aiEmergencyStop ? "primary" : "danger"}
                  size="sm"
                  onClick={() =>
                    setPendingAction({
                      title: aiEmergencyStop ? "Resume AI traffic" : "Activate Emergency AI Stop",
                      description: aiEmergencyStop
                        ? "AI generation and evaluation traffic will be re-enabled immediately."
                        : "All Groq, Gemini and OpenAI requests will immediately be halted until manually re-enabled.",
                      variant: aiEmergencyStop ? "primary" : "danger",
                      payload: { aiEmergencyStop: !aiEmergencyStop }
                    })
                  }
                >
                  {aiEmergencyStop ? "Resume AI Traffic" : "Stop All AI"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border-default bg-surface shadow-card">
            <CardContent className="space-y-4 p-5">
              <h2 className="font-display text-base font-bold text-ink">Routing & Budget Warnings</h2>
              <label className="flex items-center justify-between rounded-xl border border-border-default px-4 py-3 text-sm font-semibold text-ink">
                Enable Groq primary provider
                <input
                  type="checkbox"
                  checked={groqEnabled}
                  onChange={(event) => setGroqEnabled(event.target.checked)}
                  className="h-4 w-4 accent-[#3158EB]"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-border-default px-4 py-3 text-sm">
                <span>
                  <span className="block font-semibold text-ink">Enable Gemini fallback</span>
                  <span className="text-xs text-muted">Disable to force fallback handling</span>
                </span>
                <input
                  type="checkbox"
                  checked={geminiEnabled}
                  onChange={(e) => setGeminiEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#3158EB]"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-border-default px-4 py-3 text-sm">
                <span>
                  <span className="block font-semibold text-ink">Enable OpenAI fallback provider</span>
                  <span className="text-xs text-muted">
                    Used for supported tasks if earlier providers fail
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={openaiFallbackEnabled}
                  onChange={(e) => setOpenaiFallbackEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#3158EB]"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Daily budget warning (USD)"
                  type="number"
                  min={1}
                  step="1"
                  value={dailyBudget}
                  onChange={(e) => setDailyBudget(e.target.value)}
                />
                <Input
                  label="Monthly budget warning (USD)"
                  type="number"
                  min={1}
                  step="1"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => {
                    if (
                      !Number.isFinite(parsedDaily) ||
                      parsedDaily <= 0 ||
                      !Number.isFinite(parsedMonthly) ||
                      parsedMonthly <= 0
                    ) {
                      toast.error("Budget thresholds must be positive numbers.");
                      return;
                    }
                    setPendingAction({
                      title: "Save AI routing & budget settings",
                      description:
                        "Changes take effect within 30 seconds across API instances and will be recorded in the audit log.",
                      variant: "primary",
                      payload: {
                        groqEnabled,
                        geminiEnabled,
                        openaiFallbackEnabled,
                        dailyAiBudgetUsd: parsedDaily,
                        monthlyAiBudgetUsd: parsedMonthly
                      }
                    });
                  }}
                >
                  Save AI Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <AdminReasonModal
        open={Boolean(pendingAction)}
        title={pendingAction?.title ?? "Confirm AI update"}
        description={pendingAction?.description ?? ""}
        confirmVariant={pendingAction?.variant ?? "primary"}
        loading={updateMutation.isPending}
        onClose={() => setPendingAction(null)}
        onConfirm={(reason) => {
          if (!pendingAction) return;
          updateMutation.mutate({ ...pendingAction.payload, reason });
        }}
      />
    </div>
  );
}

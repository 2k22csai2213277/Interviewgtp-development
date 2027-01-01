import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, SlidersHorizontal } from "lucide-react";
import toast from "react-hot-toast";
import { AdminPageHeader, AdminPendingBanner, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Skeleton } from "../../components/ui/Skeleton";
import { adminService, type FeatureFlags, type PlanLimits } from "../../services/admin";

const DEFAULT_FREE: PlanLimits = {
  evaluationsPerDay: 5,
  mocksPerMonth: 1,
  maxResumes: 1,
  canAccessPremiumQuestions: false
};

const DEFAULT_PRO: PlanLimits = {
  evaluationsPerDay: 200,
  mocksPerMonth: 50,
  maxResumes: 20,
  canAccessPremiumQuestions: true
};

const DEFAULT_FLAGS: FeatureFlags = {
  voicePractice: true,
  companyPacks: true,
  resumeDrills: true,
  leaderboard: true
};

export default function AdminFeatures() {
  const queryClient = useQueryClient();
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [freeLimits, setFreeLimits] = useState<PlanLimits>(DEFAULT_FREE);
  const [proLimits, setProLimits] = useState<PlanLimits>(DEFAULT_PRO);
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [confirmSave, setConfirmSave] = useState<{
    title: string;
    description: string;
    variant: "primary" | "danger";
    payload: {
      maintenanceMode?: boolean;
      planLimitsFree?: PlanLimits;
      planLimitsPro?: PlanLimits;
      featureFlags?: FeatureFlags;
    };
  } | null>(null);

  const featuresQuery = useQuery({
    queryKey: ["admin", "features"],
    queryFn: () => adminService.features(),
    staleTime: 15_000
  });

  useEffect(() => {
    const d = featuresQuery.data;
    if (!d) return;
    setMaintenanceMode(d.maintenanceMode);
    setFreeLimits(d.planLimitsFree);
    setProLimits(d.planLimitsPro);
    setFlags(d.featureFlags);
  }, [featuresQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (v: {
      maintenanceMode?: boolean;
      planLimitsFree?: PlanLimits;
      planLimitsPro?: PlanLimits;
      featureFlags?: FeatureFlags;
      reason: string;
    }) => adminService.updateFeatures(v),
    onSuccess: async () => {
      toast.success("Features & quotas updated and audited.");
      setConfirmSave(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "features"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
    }
  });

  const data = featuresQuery.data;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Features & Quotas"
        description="Single source of truth for plan limits, feature toggles, and maintenance mode. Reused directly by the entitlement service."
        actions={
          data ? (
            <Badge tone={data.source === "database" ? "emerald" : "amber"}>
              {data.source === "database" ? "Database backed" : "Built-in defaults"}
            </Badge>
          ) : null
        }
      />

      {data?.source === "defaults" ? <AdminPendingBanner migration="021" /> : null}

      {featuresQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <Card className="border-amber-200 bg-amber-50/50 shadow-card dark:border-[#6B4817] dark:bg-[#3A280D]/40">
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <p className="flex items-center gap-2 font-display text-base font-bold text-ink">
                  <AlertTriangle className="h-4 w-4 text-[#A45808] dark:text-[#FFCC84]" aria-hidden="true" />
                  Maintenance Mode
                </p>
                <p className="mt-1 text-xs text-muted">
                  Signals maintenance state to operations and gated platform features. Status:{" "}
                  <strong className="text-ink">{maintenanceMode ? "ON" : "OFF"}</strong>
                </p>
              </div>
              <Button
                type="button"
                variant={maintenanceMode ? "primary" : "danger"}
                size="sm"
                onClick={() =>
                  setConfirmSave({
                    title: maintenanceMode ? "Disable Maintenance Mode" : "Enable Maintenance Mode",
                    description: maintenanceMode
                      ? "Normal platform operations will resume."
                      : "This marks the platform in maintenance mode in platform_settings.",
                    variant: maintenanceMode ? "primary" : "danger",
                    payload: { maintenanceMode: !maintenanceMode }
                  })
                }
              >
                {maintenanceMode ? "Turn Off Maintenance" : "Enable Maintenance"}
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border-default bg-surface shadow-card">
              <CardContent className="space-y-4 p-5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-ink">Free Plan Limits</h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Evaluations / day"
                    type="number"
                    min={0}
                    value={String(freeLimits.evaluationsPerDay)}
                    onChange={(e) =>
                      setFreeLimits((prev) => ({ ...prev, evaluationsPerDay: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Mocks / month"
                    type="number"
                    min={0}
                    value={String(freeLimits.mocksPerMonth)}
                    onChange={(e) =>
                      setFreeLimits((prev) => ({ ...prev, mocksPerMonth: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Max resumes"
                    type="number"
                    min={0}
                    value={String(freeLimits.maxResumes)}
                    onChange={(e) =>
                      setFreeLimits((prev) => ({ ...prev, maxResumes: Number(e.target.value) }))
                    }
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={freeLimits.canAccessPremiumQuestions}
                    onChange={(e) =>
                      setFreeLimits((prev) => ({ ...prev, canAccessPremiumQuestions: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#3158EB]"
                  />
                  Allow access to premium questions
                </label>
              </CardContent>
            </Card>

            <Card className="border-border-default bg-surface shadow-card">
              <CardContent className="space-y-4 p-5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-accent-text" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-ink">Pro Plan Limits</h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Evaluations / day"
                    type="number"
                    min={0}
                    value={String(proLimits.evaluationsPerDay)}
                    onChange={(e) =>
                      setProLimits((prev) => ({ ...prev, evaluationsPerDay: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Mocks / month"
                    type="number"
                    min={0}
                    value={String(proLimits.mocksPerMonth)}
                    onChange={(e) =>
                      setProLimits((prev) => ({ ...prev, mocksPerMonth: Number(e.target.value) }))
                    }
                  />
                  <Input
                    label="Max resumes"
                    type="number"
                    min={0}
                    value={String(proLimits.maxResumes)}
                    onChange={(e) =>
                      setProLimits((prev) => ({ ...prev, maxResumes: Number(e.target.value) }))
                    }
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={proLimits.canAccessPremiumQuestions}
                    onChange={(e) =>
                      setProLimits((prev) => ({ ...prev, canAccessPremiumQuestions: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#3158EB]"
                  />
                  Allow access to premium questions
                </label>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border-default bg-surface shadow-card">
            <CardContent className="space-y-4 p-5">
              <h2 className="font-display text-base font-bold text-ink">Feature Flags</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["voicePractice", "Voice Practice"],
                    ["companyPacks", "Company Packs"],
                    ["resumeDrills", "Resume Drills"],
                    ["leaderboard", "Leaderboard"]
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-border-default px-4 py-3 text-sm"
                  >
                    <span className="font-medium text-ink">{label}</span>
                    <input
                      type="checkbox"
                      checked={flags[key]}
                      onChange={(e) => setFlags((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="h-4 w-4 accent-[#3158EB]"
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() =>
                    setConfirmSave({
                      title: "Save plan limits & feature flags",
                      description:
                        "These values immediately become the authoritative runtime entitlements (30s cache TTL).",
                      variant: "primary",
                      payload: {
                        planLimitsFree: freeLimits,
                        planLimitsPro: proLimits,
                        featureFlags: flags
                      }
                    })
                  }
                >
                  Save Entitlements & Flags
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <AdminReasonModal
        open={Boolean(confirmSave)}
        title={confirmSave?.title ?? "Save settings"}
        description={confirmSave?.description ?? ""}
        confirmVariant={confirmSave?.variant ?? "primary"}
        loading={saveMutation.isPending}
        onClose={() => setConfirmSave(null)}
        onConfirm={(reason) => {
          if (!confirmSave) return;
          saveMutation.mutate({ ...confirmSave.payload, reason });
        }}
      />
    </div>
  );
}

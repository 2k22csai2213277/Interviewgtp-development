import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Gift } from "lucide-react";
import toast from "react-hot-toast";
import { AdminPageHeader, AdminPendingBanner, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

export default function AdminSubscriptions() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"paid" | "promos">("paid");
  const [grantOpen, setGrantOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [grantedPlan, setGrantedPlan] = useState<"pro" | "enterprise">("pro");
  const [expiresAt, setExpiresAt] = useState(() =>
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [reason, setReason] = useState("");
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const subsQuery = useQuery({
    queryKey: ["admin", "subscriptions", "paid"],
    queryFn: () => adminService.listSubscriptions({ limit: 50, offset: 0 })
  });
  const promosQuery = useQuery({
    queryKey: ["admin", "subscriptions", "promos"],
    queryFn: adminService.listPromos
  });

  const grantMutation = useMutation({
    mutationFn: adminService.grantPromo,
    onSuccess: async () => {
      toast.success("Promotional access granted (separate from paid billing).");
      setGrantOpen(false);
      setUserId("");
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "subscriptions"] });
    }
  });

  const revokeMutation = useMutation({
    mutationFn: (v: { id: string; reason: string }) => adminService.revokePromo(v.id, v.reason),
    onSuccess: async () => {
      toast.success("Promotional access revoked.");
      setRevokeId(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "subscriptions"] });
    }
  });

  const handleGrant = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      toast.error("Provide a reason (min 5 characters).");
      return;
    }
    grantMutation.mutate({
      userId: userId.trim(),
      grantedPlan,
      expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString(),
      reason: reason.trim()
    });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Subscriptions"
        description="Stripe and Razorpay handle paid plans. Promotional Pro grants are tracked separately."
        actions={
          <Button type="button" onClick={() => setGrantOpen(true)}>
            <Gift className="h-4 w-4" aria-hidden="true" />
            Grant promo access
          </Button>
        }
      />

      {promosQuery.data && !promosQuery.data.available ? <AdminPendingBanner migration="021" /> : null}

      <div className="inline-flex rounded-xl border border-border-default bg-surface p-1">
        <button
          type="button"
          onClick={() => setTab("paid")}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${
            tab === "paid" ? "bg-accent-soft text-accent-text" : "text-muted hover:text-ink"
          }`}
        >
          Paid &amp; Free ({subsQuery.data?.total ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("promos")}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${
            tab === "promos" ? "bg-accent-soft text-accent-text" : "text-muted hover:text-ink"
          }`}
        >
          Promotional Grants ({promosQuery.data?.items.length ?? 0})
        </button>
      </div>

      {tab === "paid" ? (
        <DataState
          isLoading={subsQuery.isLoading}
          isError={subsQuery.isError}
          error={subsQuery.error}
          errorTitle="Unable to load subscriptions"
          onRetry={() => void subsQuery.refetch()}
          isEmpty={(subsQuery.data?.items.length ?? 0) === 0}
          loadingFallback={<Skeleton className="h-48 w-full" />}
          emptyProps={{
            icon: CreditCard,
            title: "No subscription records",
            description: "Profiles will appear here.",
            actionLabel: "Refresh",
            onAction: () => void subsQuery.refetch()
          }}
        >
          <Card className="overflow-hidden border-border-default bg-surface shadow-card">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                    <tr>
                      <th className="px-5 py-3">User</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Billing</th>
                      <th className="px-4 py-3">Billing reference</th>
                      <th className="px-5 py-3 text-right">Dashboard</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default">
                    {(subsQuery.data?.items ?? []).map((s) => (
                      <tr key={s.id} className="hover:bg-surface-muted/40">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink">{s.full_name || s.email}</p>
                          <p className="text-xs text-muted">{s.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={s.plan === "free" ? "gray" : "indigo"}>{s.plan}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={s.billing_past_due ? "red" : "emerald"}>
                            {s.billing_past_due ? "Past due" : "Good standing"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted">
                          {s.razorpay_subscription_id ?? s.last_payment_ref ?? s.stripe_customer_id ?? "—"}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {s.paid_until ? (
                            <span className="text-xs text-muted">
                              Paid through {new Date(s.paid_until).toLocaleDateString()}
                            </span>
                          ) : s.stripe_customer_id ? (
                            <a
                              href={`https://dashboard.stripe.com/customers/${s.stripe_customer_id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-accent-text hover:underline"
                            >
                              Open in Stripe →
                            </a>
                          ) : (
                            <span className="text-xs text-subtle">No customer</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </DataState>
      ) : (
        <DataState
          isLoading={promosQuery.isLoading}
          isError={promosQuery.isError}
          error={promosQuery.error}
          errorTitle="Unable to load promotional grants"
          onRetry={() => void promosQuery.refetch()}
          isEmpty={(promosQuery.data?.items.length ?? 0) === 0}
          loadingFallback={<Skeleton className="h-36 w-full" />}
          emptyProps={{
            icon: Gift,
            title: "No promotional grants",
            description: "Grant temporary Pro access without modifying paid billing records.",
            actionLabel: "Grant promo access",
            onAction: () => setGrantOpen(true)
          }}
        >
          <div className="space-y-3">
            {(promosQuery.data?.items ?? []).map((p) => (
              <Card key={p.id} className="border-border-default bg-surface shadow-card">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge tone="indigo">{p.granted_plan}</Badge>
                      <Badge tone={p.status === "active" ? "emerald" : "gray"}>{p.status}</Badge>
                      <span className="font-mono text-xs text-subtle">{p.user_id}</span>
                    </div>
                    <p className="text-xs text-muted">
                      Expires {formatDate(p.expires_at)} · Reason: {p.reason}
                    </p>
                  </div>
                  {p.status === "active" ? (
                    <Button type="button" variant="danger" size="sm" onClick={() => setRevokeId(p.id)}>
                      Revoke
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </DataState>
      )}

      <Modal open={grantOpen} title="Grant promotional access" onClose={() => setGrantOpen(false)}>
        <form className="space-y-4" onSubmit={handleGrant}>
          <Input
            label="User UUID"
            required
            placeholder="00000000-0000-0000-0000-000000000000"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          />
          <label className="block text-sm font-semibold text-ink">
            Granted plan
            <select
              value={grantedPlan}
              onChange={(e) => setGrantedPlan(e.target.value as "pro" | "enterprise")}
              className="mt-1.5 block h-10 w-full rounded-lg border border-border-default bg-surface px-3 text-sm font-normal"
            >
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </label>
          <Input
            label="Expiry date (UTC)"
            type="date"
            required
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
          <Input
            label="Audit reason (min 5 chars)"
            required
            minLength={5}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGrantOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={grantMutation.isPending}>
              Grant access
            </Button>
          </div>
        </form>
      </Modal>

      <AdminReasonModal
        open={Boolean(revokeId)}
        title="Revoke promotional access"
        description="This immediately removes the promotional grant and invalidates cached entitlements."
        confirmVariant="danger"
        confirmLabel="Revoke"
        loading={revokeMutation.isPending}
        onClose={() => setRevokeId(null)}
        onConfirm={(r) => {
          if (revokeId) revokeMutation.mutate({ id: revokeId, reason: r });
        }}
      />
    </div>
  );
}

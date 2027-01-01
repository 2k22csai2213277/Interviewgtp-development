import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CreditCard, ExternalLink, Receipt, RefreshCw, ShieldAlert } from "lucide-react";
import { AdminMetricCard, AdminPageHeader, AdminPendingBanner } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatDate } from "../../lib/utils";
import { adminService } from "../../services/admin";

const PAGE_SIZE = 20;

const formatMinor = (amountMinor: number, currency: string) => {
  const code = (currency || "INR").toUpperCase();
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2
    }).format(amountMinor / 100);
  } catch {
    return `${code} ${(amountMinor / 100).toFixed(2)}`;
  }
};

const statusTone = (status: string): "emerald" | "amber" | "red" | "gray" | "indigo" => {
  const normalized = status.toLowerCase();
  if (normalized === "paid" || normalized === "succeeded") return "emerald";
  if (normalized === "failed" || normalized === "disputed") return "red";
  if (normalized === "refunded" || normalized === "partial_refund") return "amber";
  if (normalized === "open" || normalized === "pending") return "indigo";
  return "gray";
};

export default function AdminPayments() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);

  const summaryQuery = useQuery({
    queryKey: ["admin", "payments", "summary", range],
    queryFn: () => adminService.paymentsSummary(range),
    staleTime: 20_000
  });

  const listQuery = useQuery({
    queryKey: ["admin", "payments", "list", status, offset],
    queryFn: () =>
      adminService.listPayments({
        limit: PAGE_SIZE,
        offset,
        status: status || undefined
      }),
    staleTime: 20_000
  });

  const summary = summaryQuery.data;
  const currency = summary?.currency ?? "INR";
  const unavailable = (summary && !summary.available) || (listQuery.data && !listQuery.data.available);
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Payments & Revenue"
        description="Stripe and Razorpay transactions from verified webhooks. Manage refunds in the original gateway."
        actions={
          <>
            <select
              aria-label="Summary date range"
              value={range}
              onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
              className="h-9 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
            <a
              href="https://dashboard.razorpay.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center rounded-lg border border-border-default px-3 text-xs text-ink"
            >
              Open Razorpay Dashboard
            </a>
            <a
              href="https://dashboard.stripe.com/payments"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Open Stripe Dashboard
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </>
        }
      />

      {summary?.gateways && (
        <div className="flex flex-wrap gap-4 rounded-xl border border-border-default bg-surface px-4 py-3 text-sm text-ink">
          <span>Stripe {summary.gateways.stripe ? "configured" : "unconfigured"}</span>
          <span>Razorpay {summary.gateways.razorpay ? "configured" : "unconfigured"}</span>
          <span>
            Razorpay subscription plans {summary.gateways.razorpayRecurring ? "configured" : "incomplete"}
          </span>
        </div>
      )}
      {unavailable ? <AdminPendingBanner migration="021" /> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminMetricCard
          label="Collected"
          value={summary?.available ? formatMinor(summary.collectedMinor ?? 0, currency) : "Pending 021"}
          hint={
            summary?.available
              ? `${summary.paidCount ?? 0} paid events`
              : "Requires stripe_transactions_mirror"
          }
          icon={CreditCard}
          tone="emerald"
        />
        <AdminMetricCard
          label="Failed"
          value={summary?.available ? formatMinor(summary.failedMinor ?? 0, currency) : "Pending 021"}
          hint={summary?.available ? `${summary.failedCount ?? 0} failed invoices` : "Requires migration 021"}
          icon={AlertCircle}
          tone="red"
        />
        <AdminMetricCard
          label="Refunded"
          value={summary?.available ? formatMinor(summary.refundedMinor ?? 0, currency) : "Pending 021"}
          hint="Issue refunds through the original gateway"
          icon={RefreshCw}
          tone="amber"
        />
        <AdminMetricCard
          label="Disputes"
          value={summary?.available ? (summary.disputedCount ?? 0) : "Pending 021"}
          hint={
            summary?.lastWebhookAt
              ? `Last Stripe webhook: ${formatDate(summary.lastWebhookAt)}`
              : "No mirrored webhook yet"
          }
          icon={ShieldAlert}
          tone="indigo"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Filter transactions by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All statuses</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
          <option value="disputed">Disputed</option>
        </select>
        <p className="text-xs text-subtle">
          No duplicate payment or refund actions are executed from this console.
        </p>
      </div>

      <DataState
        isLoading={listQuery.isLoading}
        isError={listQuery.isError}
        error={listQuery.error}
        errorTitle="Unable to load payments"
        onRetry={() => void listQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: Receipt,
          title: unavailable ? "Transaction mirror pending migration 021" : "No transactions found",
          description: unavailable
            ? "Apply local draft migration 021 after review to start recording verified payment webhook events."
            : "No verified payment transactions matched the current filter.",
          actionLabel: status ? "Clear filter" : "Refresh",
          onAction: () => {
            if (status) {
              setStatus("");
              setOffset(0);
            } else {
              void listQuery.refetch();
            }
          }
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3">Gateway / reference</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Refunded</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3">Dispute</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {items.map((tx) => (
                    <tr key={tx.id} className="hover:bg-surface-muted/40">
                      <td className="px-5 py-3 text-muted">{formatDate(tx.occurred_at)}</td>
                      <td className="px-4 py-3 font-mono text-xs text-ink">{tx.event_type}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted">
                        <div className="font-semibold text-ink">
                          {tx.event_type?.startsWith("razorpay.") ? "Razorpay" : "Stripe"}
                        </div>
                        {tx.stripe_object_id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-ink">
                        {formatMinor(tx.amount_minor, tx.currency)}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {tx.refunded_minor > 0 ? formatMinor(tx.refunded_minor, tx.currency) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone(tx.status)}>{tx.status}</Badge>
                      </td>
                      <td className="px-5 py-3">
                        {tx.dispute_status ? (
                          <Badge tone="red">{tx.dispute_status}</Badge>
                        ) : (
                          <span className="text-xs text-subtle">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {total > PAGE_SIZE ? (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </DataState>
    </div>
  );
}

import { KeyRound, Lock, ShieldCheck, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { useAdminContext } from "../../components/admin/AdminGuard";
import { Badge } from "../../components/ui/Badge";
import { Card, CardContent } from "../../components/ui/Card";

export default function AdminOverview() {
  const admin = useAdminContext();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Security Foundation
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Stage 3 is active. Operational admin modules (Users, Billing, AI, Questions) remain unexposed until
          approved for Stage 4.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="border-border-default bg-surface shadow-card">
          <CardContent className="space-y-2 p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <Badge tone="indigo">{admin.role}</Badge>
            </div>
            <p className="text-xs font-medium uppercase tracking-wide text-subtle">Verified Admin Identity</p>
            <p className="truncate text-sm font-semibold text-ink">{admin.email}</p>
          </CardContent>
        </Card>

        <Card className="border-border-default bg-surface shadow-card">
          <CardContent className="space-y-2 p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <Badge tone={admin.mfaVerified ? "emerald" : "amber"}>
                {admin.mfaVerified ? "AAL2 Verified" : "AAL1"}
              </Badge>
            </div>
            <p className="text-xs font-medium uppercase tracking-wide text-subtle">MFA Enforcement</p>
            <p className="text-sm font-semibold text-ink">
              {admin.requireMfa ? "Required on every admin route" : "Optional for this record"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border-default bg-surface shadow-card">
          <CardContent className="space-y-2 p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted text-ink">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </span>
              <Badge tone="gray">{admin.permissions.length} perms</Badge>
            </div>
            <p className="text-xs font-medium uppercase tracking-wide text-subtle">Active Permissions</p>
            <p className="text-xs leading-5 text-muted">
              {admin.permissions.length > 0 ? admin.permissions.join(", ") : "None assigned"}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Link
          to="/admin/security"
          className="group rounded-2xl border border-border-default bg-surface p-5 shadow-card transition-colors hover:border-blue-500/50"
        >
          <h2 className="font-display text-base font-semibold text-ink group-hover:text-accent-text">
            Admin Accounts &amp; Roles →
          </h2>
          <p className="mt-1 text-sm text-muted">
            Manage the explicit `admin_users` allowlist, MFA requirements, and role assignments with mandatory
            audit reasons.
          </p>
        </Link>

        <Link
          to="/admin/audit-logs"
          className="group rounded-2xl border border-border-default bg-surface p-5 shadow-card transition-colors hover:border-blue-500/50"
        >
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-accent-text" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-ink group-hover:text-accent-text">
              Append-Only Audit Logs →
            </h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            Inspect immutable, sanitized before/after JSON records for every privileged administrative action.
          </p>
        </Link>
      </div>
    </div>
  );
}

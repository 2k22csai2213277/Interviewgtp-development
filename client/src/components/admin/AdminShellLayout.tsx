import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Bot,
  ChevronRight,
  Cpu,
  CreditCard,
  FileText,
  LayoutDashboard,
  Menu,
  Receipt,
  Shield,
  ShieldCheck,
  Sliders,
  Trophy,
  Users,
  X
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AccountMenu } from "../layout/AccountMenu";
import { Badge } from "../ui/Badge";
import { BrandLogo } from "../ui/BrandLogo";
import { ThemeToggle } from "../ui/ThemeToggle";
import { cn } from "../../lib/utils";
import { useAdminContext } from "./AdminGuard";

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      {
        to: "/admin/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        end: false,
        perm: "dashboard.read"
      },
      { to: "/admin", label: "Security Status", icon: ShieldCheck, end: true, perm: null }
    ]
  },
  {
    label: "Operations",
    items: [
      { to: "/admin/users", label: "Users", icon: Users, end: false, perm: "users.read" },
      {
        to: "/admin/subscriptions",
        label: "Subscriptions",
        icon: CreditCard,
        end: false,
        perm: "subscriptions.read"
      },
      { to: "/admin/payments", label: "Payments", icon: Receipt, end: false, perm: "payments.read" },
      { to: "/admin/interviews", label: "Interviews", icon: Bot, end: false, perm: "interviews.read" },
      { to: "/admin/questions", label: "Question Bank", icon: BookOpen, end: false, perm: "questions.read" },
      { to: "/admin/leaderboard", label: "Leaderboard", icon: Trophy, end: false, perm: "leaderboard.read" }
    ]
  },
  {
    label: "Platform",
    items: [
      { to: "/admin/ai", label: "AI Management", icon: Cpu, end: false, perm: "ai.read" },
      { to: "/admin/features", label: "Features & Quotas", icon: Sliders, end: false, perm: "quotas.read" },
      { to: "/admin/system-health", label: "System Health", icon: Activity, end: false, perm: "system.read" }
    ]
  },
  {
    label: "Security",
    items: [
      { to: "/admin/security", label: "Admin Accounts", icon: Shield, end: false, perm: "security.read" },
      { to: "/admin/audit-logs", label: "Audit Logs", icon: FileText, end: false, perm: "audit.read" }
    ]
  }
] as const;

const ROUTE_TITLES: Array<[string, string]> = [
  ["/admin/dashboard", "Dashboard"],
  ["/admin/users", "User Management"],
  ["/admin/subscriptions", "Subscriptions"],
  ["/admin/payments", "Payments & Revenue"],
  ["/admin/ai", "AI Management"],
  ["/admin/features", "Features & Quotas"],
  ["/admin/questions", "Question Bank CMS"],
  ["/admin/interviews", "Interviews"],
  ["/admin/leaderboard", "Leaderboard Moderation"],
  ["/admin/system-health", "System Health"],
  ["/admin/security", "Admin Accounts"],
  ["/admin/audit-logs", "Audit Logs"]
];

const getBreadcrumb = (pathname: string): string => {
  const hit = ROUTE_TITLES.find(([prefix]) => pathname.startsWith(prefix));
  return hit ? hit[1] : "Security Overview";
};

export const AdminShellLayout = ({ children }: { children: ReactNode }) => {
  const admin = useAdminContext();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderLinks = (onNavigate?: () => void) => (
    <div className="space-y-5">
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter(
          (item) => !item.perm || admin.permissions.includes(item.perm) || admin.role === "SUPER_ADMIN"
        );
        if (items.length === 0) return null;
        return (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.1em] text-subtle">
              {group.label}
            </p>
            <nav aria-label={`${group.label} navigation`} className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-[38px] items-center gap-2.5 rounded-xl px-3 py-1.5 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                        isActive
                          ? "bg-accent-soft text-accent-text"
                          : "text-muted hover:bg-surface-muted hover:text-ink"
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border-default bg-surface lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-border-default px-4">
          <Link to="/admin/dashboard" className="inline-flex items-center gap-2">
            <BrandLogo size={28} />
          </Link>
          <Badge tone="indigo">Admin</Badge>
        </div>

        <div className="flex-1 overflow-y-auto p-3">{renderLinks()}</div>

        <div className="border-t border-border-default p-3">
          <Link
            to="/dashboard"
            className="flex min-h-[38px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to workspace
          </Link>
        </div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-64 flex-col bg-surface shadow-elevated">
            <div className="flex h-16 items-center justify-between border-b border-border-default px-4">
              <div className="flex items-center gap-2">
                <BrandLogo size={26} />
                <Badge tone="indigo">Admin</Badge>
              </div>
              <button
                type="button"
                aria-label="Close admin menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">{renderLinks(() => setMobileOpen(false))}</div>
            <div className="border-t border-border-default p-3">
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[38px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted hover:bg-surface-muted hover:text-ink"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to workspace
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border-default bg-surface/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-default text-ink hover:bg-surface-muted lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
              <Link to="/admin/dashboard" className="font-medium text-muted hover:text-ink">
                Admin
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-subtle" aria-hidden="true" />
              <span className="truncate font-semibold text-ink">{getBreadcrumb(location.pathname)}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <ThemeToggle compact />
            </div>
            <AccountMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
};

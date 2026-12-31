import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, CreditCard, LogOut, Settings } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { initials } from "../../lib/utils";
import { Badge } from "../ui/Badge";

export const AccountMenu = () => {
  const { profile, logoutMutation } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const displayName = profile?.full_name?.trim() || profile?.email || "Account";
  const planLabel = profile?.plan === "pro" ? "Pro" : profile?.plan === "enterprise" ? "Enterprise" : "Free";

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Open account menu"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[40px] items-center gap-2 rounded-full border border-border-default bg-surface py-1 pl-1 pr-2.5 text-sm font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
          {initials(profile?.full_name ?? profile?.email)}
        </span>
        <span className="hidden max-w-[140px] truncate sm:inline">{displayName}</span>
        <ChevronDown className="h-4 w-4 text-subtle" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account options"
          className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-border-default bg-surface p-1.5 shadow-elevated focus:outline-none"
        >
          <div className="border-b border-border-default px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
              <Badge tone={profile?.plan === "pro" ? "indigo" : "gray"}>{planLabel}</Badge>
            </div>
            {profile?.email ? <p className="mt-0.5 truncate text-xs text-subtle">{profile.email}</p> : null}
          </div>

          <div className="py-1">
            <Link
              to="/pricing"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-accent-soft hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <CreditCard className="h-4 w-4 text-subtle" aria-hidden="true" />
              Pricing &amp; billing
            </Link>
            <Link
              to="/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-accent-soft hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Settings className="h-4 w-4 text-subtle" aria-hidden="true" />
              Settings
            </Link>
          </div>

          <div className="border-t border-border-default pt-1">
            <button
              type="button"
              role="menuitem"
              disabled={logoutMutation.isPending}
              onClick={() => {
                setOpen(false);
                logoutMutation.mutate();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-danger transition-colors hover:bg-red-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:hover:bg-[#3C1B21]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

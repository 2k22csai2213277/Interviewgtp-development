import { useEffect, useRef } from "react";
import { Link, NavLink } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { BrandLogo } from "../ui/BrandLogo";
import { APP_NAV_ITEMS } from "./navigation";
import { cn } from "../../lib/utils";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])'
].join(",");

const GROUPS: Array<{ key: "top" | "practice" | "progress"; label: string | null }> = [
  { key: "top", label: null },
  { key: "practice", label: "PRACTICE" },
  { key: "progress", label: "PROGRESS" }
];

export const Sidebar = ({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }: SidebarProps) => {
  const drawerRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (mobileOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      const focusFirst = () => {
        const focusables = drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
        if (focusables?.length) {
          focusables[0].focus();
        } else {
          drawerRef.current?.focus();
        }
      };
      const raf = window.requestAnimationFrame(focusFirst);

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCloseMobile();
          return;
        }
        if (event.key === "Tab" && drawerRef.current) {
          const items = Array.from(drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
          if (!items.length) return;
          const first = items[0];
          const last = items[items.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          } else if (!drawerRef.current.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
          }
        }
      };

      document.addEventListener("keydown", onKeyDown);
      return () => {
        window.cancelAnimationFrame(raf);
        document.removeEventListener("keydown", onKeyDown);
      };
    }

    if (!mobileOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous && document.contains(previous)) {
        previous.focus();
      }
    }

    return undefined;
  }, [mobileOpen, onCloseMobile]);

  const navLinks = (isMobile: boolean) => {
    const showLabel = isMobile || !collapsed;
    return (
      <nav aria-label={isMobile ? "Mobile drawer navigation" : "Primary navigation"} className="space-y-5">
        {GROUPS.map((group) => {
          const items = APP_NAV_ITEMS.filter((item) => item.group === group.key);
          return (
            <div key={group.key} className="space-y-1">
              {group.label && showLabel ? (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">
                  {group.label}
                </p>
              ) : group.label && !showLabel ? (
                <div className="mx-3 my-2 h-px bg-border-default" aria-hidden="true" />
              ) : null}
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={!showLabel ? item.label : undefined}
                    aria-label={!showLabel ? item.label : undefined}
                    onClick={isMobile ? onCloseMobile : undefined}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-[42px] items-center gap-3 rounded-lg border px-3 py-2 text-[14px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                        !showLabel && "justify-center px-0",
                        isActive
                          ? "border-blue-200 bg-accent-soft text-accent-text dark:border-[#2C4782]"
                          : "border-transparent text-muted hover:bg-surface-muted hover:text-ink"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={cn(
                            "h-[18px] w-[18px] shrink-0",
                            isActive ? "text-accent-text" : "text-subtle"
                          )}
                          aria-hidden="true"
                        />
                        {showLabel ? <span className="truncate">{item.label}</span> : null}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>
    );
  };

  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 border-r border-border-default bg-surface transition-[width] duration-150 ease-summit lg:flex lg:flex-col",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-border-default px-4",
            collapsed && "justify-center px-0"
          )}
        >
          <Link
            to="/dashboard"
            aria-label="InterviewGPT home"
            className="inline-flex items-center overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <BrandLogo size={32} showWordmark={!collapsed} />
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">{navLinks(false)}</div>

        <div className="border-t border-border-default p-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
              collapsed && "justify-center px-0"
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            ref={drawerRef}
            tabIndex={-1}
            className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border-default bg-surface shadow-elevated outline-none"
          >
            <div className="flex h-16 items-center justify-between border-b border-border-default px-4">
              <Link
                to="/dashboard"
                onClick={onCloseMobile}
                className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <BrandLogo size={32} />
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={onCloseMobile}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">{navLinks(true)}</div>
          </div>
        </div>
      ) : null}
    </>
  );
};

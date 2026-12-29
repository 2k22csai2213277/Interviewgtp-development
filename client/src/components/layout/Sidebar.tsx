import { useEffect, useRef } from "react";
import { Link, NavLink } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, Terminal, X } from "lucide-react";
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
      // Run after drawer mounts into DOM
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

  const navLinks = (isMobile: boolean) => (
    <nav aria-label={isMobile ? "Mobile drawer navigation" : "Primary navigation"} className="space-y-1">
      {APP_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const showLabel = isMobile || !collapsed;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            title={!showLabel ? item.label : undefined}
            aria-label={!showLabel ? item.label : undefined}
            onClick={isMobile ? onCloseMobile : undefined}
            className={({ isActive }) =>
              cn(
                "flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                !showLabel && "justify-center px-0",
                isActive
                  ? "bg-accent-soft text-accent-text"
                  : "text-muted hover:bg-surface-muted hover:text-ink"
              )
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {showLabel ? <span className="truncate">{item.label}</span> : null}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <>
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border-default bg-surface transition-[width] duration-150 lg:flex lg:flex-col",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-border-default px-3",
            collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link
            to="/dashboard"
            aria-label="InterviewGPT home"
            className="flex items-center gap-2.5 overflow-hidden rounded-md text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Terminal className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed ? <span className="font-display truncate tracking-tight">InterviewGPT</span> : null}
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto p-3">{navLinks(false)}</div>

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
          <div className="fixed inset-0 bg-slate-950/50" onClick={onCloseMobile} aria-hidden="true" />
          <div
            ref={drawerRef}
            tabIndex={-1}
            className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border-default bg-surface shadow-xl outline-none"
          >
            <div className="flex h-14 items-center justify-between border-b border-border-default px-4">
              <Link
                to="/dashboard"
                onClick={onCloseMobile}
                className="flex items-center gap-2.5 rounded-md text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <Terminal className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="font-display tracking-tight">InterviewGPT</span>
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
            <div className="flex-1 overflow-y-auto p-3">{navLinks(true)}</div>
          </div>
        </div>
      ) : null}
    </>
  );
};

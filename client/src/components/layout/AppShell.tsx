import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, Sparkles } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { AccountMenu } from "./AccountMenu";
import { MobileBottomNav } from "./MobileBottomNav";
import { APP_NAV_ITEMS } from "./navigation";
import { BrandLogo } from "../ui/BrandLogo";
import { ThemeToggle } from "../ui/ThemeToggle";
import { useAuth } from "../../hooks/useAuth";

const SIDEBAR_COLLAPSED_KEY = "interviewgpt:sidebar-collapsed";

const AppShellOverlayContext = createContext<(active: boolean) => void>(() => {});

/** Marks the surrounding app shell navigation (sidebar, header, bottom nav) as inert while a focus overlay is open. */
export const useAppShellOverlay = (active: boolean) => {
  const setOverlayActive = useContext(AppShellOverlayContext);
  useEffect(() => {
    setOverlayActive(active);
    return () => setOverlayActive(false);
  }, [active, setOverlayActive]);
};

const getRouteTitle = (pathname: string): string => {
  const match = APP_NAV_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
  if (match) return match.label;
  if (pathname.startsWith("/session/")) return "Practice session";
  if (pathname.startsWith("/sessions/")) return "Session results";
  if (pathname === "/settings") return "Settings";
  if (pathname === "/pricing") return "Pricing & billing";
  return "InterviewGPT";
};

const applyInert = (el: HTMLElement | null, inert: boolean) => {
  if (!el) return;
  if (inert) {
    el.setAttribute("inert", "");
    el.setAttribute("aria-hidden", "true");
  } else {
    el.removeAttribute("inert");
    el.removeAttribute("aria-hidden");
  }
  (el as HTMLElement & { inert?: boolean }).inert = inert;
};

export const AppShellLayout = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const { profile } = useAuth();
  const isFree = profile?.plan !== "pro" && profile?.plan !== "enterprise";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [overlayActive, setOverlayActiveState] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  const skipLinkRef = useRef<HTMLAnchorElement | null>(null);
  const sidebarWrapRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const bottomNavWrapRef = useRef<HTMLDivElement | null>(null);

  const setOverlayActive = useCallback((active: boolean) => {
    setOverlayActiveState(active);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    applyInert(skipLinkRef.current, overlayActive);
    applyInert(sidebarWrapRef.current, overlayActive);
    applyInert(headerRef.current, overlayActive);
    applyInert(bottomNavWrapRef.current, overlayActive);
  }, [overlayActive]);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };

  return (
    <AppShellOverlayContext.Provider value={setOverlayActive}>
      <div className="flex min-h-screen bg-canvas text-ink">
        <a
          ref={skipLinkRef}
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:outline-none focus:ring-2 focus:ring-blue-400"
        >
          Skip to content
        </a>

        <div
          ref={sidebarWrapRef}
          data-shell-nav="sidebar"
          className={overlayActive ? "hidden" : "flex shrink-0"}
        >
          <Sidebar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapse}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            ref={headerRef}
            data-shell-nav="header"
            className={
              overlayActive
                ? "hidden"
                : "sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border-default bg-white/95 px-4 backdrop-blur-[16px] dark:bg-slate-950/95 sm:px-6"
            }
          >
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link
                to="/dashboard"
                aria-label="InterviewGPT home"
                className="inline-flex shrink-0 items-center lg:hidden"
              >
                <BrandLogo size={30} showWordmark={false} />
              </Link>
              <span className="hidden truncate text-[15px] font-semibold tracking-[-0.01em] text-ink sm:inline">
                {getRouteTitle(location.pathname)}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {isFree ? (
                <Link
                  to="/pricing"
                  className="hidden items-center gap-1.5 rounded-[10px] border border-blue-200 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-text transition-colors hover:bg-blue-100 dark:border-[#2C4782] dark:hover:bg-[#243F7A] md:inline-flex"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Explore Pro
                </Link>
              ) : null}
              <ThemeToggle compact />
              <AccountMenu />
            </div>
          </header>

          <main
            id="main-content"
            className={overlayActive ? "min-w-0 flex-1" : "min-w-0 flex-1 pb-20 lg:pb-0"}
          >
            {children}
          </main>
        </div>

        <div ref={bottomNavWrapRef} data-shell-nav="bottom" className={overlayActive ? "hidden" : undefined}>
          <MobileBottomNav onOpenMore={() => setMobileOpen(true)} />
        </div>
      </div>
    </AppShellOverlayContext.Provider>
  );
};

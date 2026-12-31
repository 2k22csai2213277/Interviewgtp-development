import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowRight, LogOut, Menu, X } from "lucide-react";
import { BrandLogo } from "../ui/BrandLogo";
import { buttonStyles } from "../ui/Button";
import { ThemeToggle } from "../ui/ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { PUBLIC_NAV_LINKS } from "./navigation";
import { useAuth } from "../../hooks/useAuth";

export const Navbar = () => {
  const location = useLocation();
  const { isAuthenticated, logoutMutation } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="summit-nav sticky top-0 z-40">
      <div className="summit-container flex h-full items-center justify-between gap-2 sm:gap-4">
        <Link
          to="/"
          className="inline-flex shrink-0 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <span className="sm:hidden">
            <BrandLogo size={30} />
          </span>
          <span className="hidden sm:inline-flex">
            <BrandLogo size={35} />
          </span>
        </Link>

        <nav aria-label="Public navigation" className="hidden items-center gap-1 lg:flex">
          {PUBLIC_NAV_LINKS.map((link) =>
            link.to.startsWith("/#") ? (
              <a
                key={link.to}
                href={link.to}
                className="rounded-[10px] px-4 py-2.5 text-[15px] font-medium tracking-[-0.014em] text-muted transition-colors duration-150 hover:bg-accent-soft hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {link.label}
              </a>
            ) : (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-[10px] px-4 py-2.5 text-[15px] font-medium tracking-[-0.014em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:bg-accent-soft hover:text-accent-text"
                  }`
                }
              >
                {link.label}
              </NavLink>
            )
          )}
        </nav>

        <div className="flex items-center gap-2.5">
          {isAuthenticated ? (
            <>
              <Link
                to="/dashboard"
                className={buttonStyles({
                  variant: "primary",
                  size: "md",
                  className: "hidden h-[43px] rounded-[12px] px-4 text-[14.5px] sm:inline-flex"
                })}
              >
                Go to dashboard
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <AccountMenu />
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden min-h-[40px] items-center rounded-[10px] px-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-accent-soft hover:text-accent-text sm:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className={buttonStyles({
                  variant: "primary",
                  size: "md",
                  className: "hidden h-[43px] rounded-[12px] px-5 text-[14.5px] min-[430px]:inline-flex"
                })}
              >
                Get started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </>
          )}
          <button
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-border-default bg-surface text-ink transition-colors hover:bg-accent-soft hover:text-accent-text lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-border-default bg-surface px-5 py-4 shadow-elevated lg:hidden">
          <div className="flex flex-col gap-1">
            {PUBLIC_NAV_LINKS.map((link) =>
              link.to.startsWith("/#") ? (
                <a
                  key={link.to}
                  href={link.to}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-accent-soft hover:text-accent-text"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-accent-soft hover:text-accent-text"
                >
                  {link.label}
                </Link>
              )
            )}
            <div className="flex min-h-[44px] items-center justify-between px-3 py-2">
              <span className="text-sm font-medium text-muted">Theme</span>
              <ThemeToggle />
            </div>
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className={buttonStyles({
                    variant: "primary",
                    size: "md",
                    className: "mt-2 min-h-[44px] w-full rounded-[12px]"
                  })}
                >
                  Go to dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  disabled={logoutMutation.isPending}
                  onClick={() => {
                    setMobileOpen(false);
                    logoutMutation.mutate();
                  }}
                  className="mt-1 flex min-h-[44px] w-full items-center gap-2 rounded-[10px] px-3 text-left text-[15px] font-medium text-danger transition-colors hover:bg-red-50 disabled:opacity-50 dark:hover:bg-[#3C1B21]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="flex min-h-[44px] items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-accent-soft hover:text-accent-text"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className={buttonStyles({
                    variant: "primary",
                    size: "md",
                    className: "mt-2 min-h-[44px] w-full rounded-[12px] min-[430px]:hidden"
                  })}
                >
                  Get started
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
};

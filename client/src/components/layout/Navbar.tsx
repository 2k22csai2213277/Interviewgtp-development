import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu, Terminal, X } from "lucide-react";
import { buttonStyles } from "../ui/Button";
import { ThemeToggle } from "../ui/ThemeToggle";
import { PUBLIC_NAV_LINKS } from "./navigation";

export const Navbar = () => {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-border-default bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-base font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Terminal className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display tracking-tight">InterviewGPT</span>
        </Link>

        <nav aria-label="Public navigation" className="hidden items-center gap-1 md:flex">
          {PUBLIC_NAV_LINKS.map((link) =>
            link.to.startsWith("/#") ? (
              <a
                key={link.to}
                href={link.to.slice(1)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {link.label}
              </a>
            ) : (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? "bg-accent-soft text-accent-text"
                      : "text-muted hover:bg-surface-muted hover:text-ink"
                  }`
                }
              >
                {link.label}
              </NavLink>
            )
          )}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <ThemeToggle compact />
          </div>
          <Link
            to="/login"
            className={buttonStyles({ variant: "ghost", size: "sm", className: "hidden sm:inline-flex" })}
          >
            Log in
          </Link>
          <Link to="/signup" className={buttonStyles({ variant: "primary", size: "sm" })}>
            Get started
          </Link>
          <button
            type="button"
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-default text-ink md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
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
        <div className="border-t border-border-default bg-surface px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {PUBLIC_NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to.startsWith("/#") ? "/" : link.to}
                className="flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
              >
                {link.label}
              </Link>
            ))}
            <div className="flex min-h-[44px] items-center justify-between px-3 py-2">
              <span className="text-sm font-medium text-muted">Theme</span>
              <ThemeToggle />
            </div>
            <Link
              to="/login"
              className="flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
            >
              Log in
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
};

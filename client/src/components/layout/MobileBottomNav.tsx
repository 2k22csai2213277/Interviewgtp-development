import { NavLink } from "react-router-dom";
import { Menu } from "lucide-react";
import { APP_NAV_ITEMS, MOBILE_PRIMARY_ROUTES } from "./navigation";
import { cn } from "../../lib/utils";

interface MobileBottomNavProps {
  onOpenMore: () => void;
}

const primaryItems = APP_NAV_ITEMS.filter((item) => MOBILE_PRIMARY_ROUTES.has(item.to));

export const MobileBottomNav = ({ onOpenMore }: MobileBottomNavProps) => (
  <nav
    aria-label="Mobile navigation"
    className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border-default bg-surface/95 backdrop-blur lg:hidden"
  >
    {primaryItems.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              "relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600",
              isActive
                ? "text-accent-text before:absolute before:inset-x-3 before:top-0 before:h-0.5 before:rounded-full before:bg-blue-600 dark:before:bg-blue-300"
                : "text-subtle hover:text-ink"
            )
          }
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="truncate">{item.shortLabel}</span>
        </NavLink>
      );
    })}
    <button
      type="button"
      onClick={onOpenMore}
      aria-label="Open more navigation links"
      className="flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-subtle transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
    >
      <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span>More</span>
    </button>
  </nav>
);

import { Monitor, Moon, Sun } from "lucide-react";
import { useThemeStore, type ThemePreference } from "../../store/themeStore";

const OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Monitor }> = [
  { value: "system", label: "System theme", icon: Monitor },
  { value: "light", label: "Light theme", icon: Sun },
  { value: "dark", label: "Dark theme", icon: Moon }
];

export const ThemeToggle = ({ compact = false }: { compact?: boolean }) => {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex items-center rounded-lg border border-border-default bg-surface-muted p-0.5"
    >
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = theme === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setTheme(option.value)}
            title={option.label}
            aria-label={option.label}
            aria-pressed={active}
            className={`inline-flex min-h-[32px] min-w-[32px] items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active ? "bg-surface text-ink shadow-sm" : "text-subtle hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {!compact ? <span className="hidden xl:inline capitalize">{option.value}</span> : null}
          </button>
        );
      })}
    </div>
  );
};

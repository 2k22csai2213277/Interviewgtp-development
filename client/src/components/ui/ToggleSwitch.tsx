import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/utils";

interface ToggleSwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  description?: string;
  icon?: ReactNode;
  checked: boolean;
}

export const ToggleSwitch = forwardRef<HTMLInputElement, ToggleSwitchProps>(
  ({ label, description, icon, checked, id, className, disabled, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const descId = description ? `${inputId}-desc` : undefined;

    return (
      <label
        htmlFor={inputId}
        className={cn(
          "flex min-h-[64px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-border-default bg-surface-muted p-4 transition-colors hover:border-border-strong",
          disabled && "cursor-not-allowed opacity-60",
          className
        )}
      >
        <span className="flex min-w-0 flex-1 items-start gap-3">
          {icon ? (
            <span className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface text-ink sm:flex">
              {icon}
            </span>
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">{label}</span>
            {description ? (
              <span id={descId} className="mt-1 block text-sm leading-5 text-muted [overflow-wrap:anywhere]">
                {description}
              </span>
            ) : null}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "hidden text-xs font-semibold sm:inline",
              checked ? "text-blue-600 dark:text-blue-400" : "text-muted"
            )}
          >
            {checked ? "On" : "Off"}
          </span>
          <span className="relative inline-flex h-11 w-14 items-center justify-center">
            <input
              ref={ref}
              id={inputId}
              type="checkbox"
              role="switch"
              aria-checked={checked}
              aria-describedby={descId}
              checked={checked}
              disabled={disabled}
              className="peer sr-only"
              {...props}
            />
            <span className="h-7 w-12 rounded-full border border-border-strong bg-slate-200 transition-colors peer-checked:border-blue-600 peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600 peer-focus-visible:ring-offset-2 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-950" />
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute left-2 h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
                checked ? "translate-x-5" : "translate-x-0"
              )}
            />
          </span>
        </span>
      </label>
    );
  }
);

ToggleSwitch.displayName = "ToggleSwitch";

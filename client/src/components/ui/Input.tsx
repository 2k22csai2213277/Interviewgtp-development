import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => (
    <label className="block space-y-1.5" htmlFor={id}>
      {label ? <span className="text-sm font-medium text-ink">{label}</span> : null}
      <input
        ref={ref}
        id={id}
        className={cn(
          "h-11 w-full rounded-[10px] border border-border-default bg-surface px-3.5 text-sm text-ink placeholder:text-subtle outline-none transition-all duration-150 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:bg-surface-muted disabled:text-subtle",
          error ? "border-[#C43443] focus:border-[#C43443] focus:ring-red-500/20 dark:border-[#FF989B]" : "",
          className
        )}
        {...props}
      />
      {error ? <span className="text-xs font-medium text-danger">{error}</span> : null}
    </label>
  )
);

Input.displayName = "Input";

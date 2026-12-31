import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-blue-600 text-white shadow-[0_2px_8px_rgba(49,88,235,0.22)] hover:bg-blue-700 hover:shadow-[0_6px_16px_rgba(49,88,235,0.28)] active:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-blue-300 dark:focus-visible:ring-offset-slate-950",
  secondary:
    "bg-slate-900 text-white shadow-card hover:bg-slate-800 active:bg-slate-950 dark:bg-[#E9EFFF] dark:text-[#101C36] dark:hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950",
  outline:
    "border border-border-default bg-surface text-ink shadow-[0_1px_2px_#19356D04] hover:border-border-strong hover:bg-surface-muted active:bg-slate-200/70 dark:active:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950",
  ghost:
    "text-muted hover:bg-accent-soft hover:text-accent-text active:bg-blue-100/70 dark:active:bg-blue-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950",
  danger:
    "bg-[#C43443] text-white hover:bg-[#A82A37] active:bg-[#8E222D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 dark:bg-[#B33340] dark:hover:bg-[#C43443] dark:focus-visible:ring-offset-slate-950"
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm rounded-[10px]",
  md: "h-10 px-4 text-sm rounded-[11px]",
  lg: "h-12 px-6 text-[15px] rounded-[12px]",
  icon: "h-10 w-10 p-0 rounded-[10px]"
};

export const buttonStyles = (options?: { variant?: ButtonVariant; size?: ButtonSize; className?: string }) =>
  cn(
    "inline-flex select-none items-center justify-center gap-2 font-semibold tracking-[-0.01em] transition-all duration-150 ease-summit hover:-translate-y-px active:translate-y-0 cursor-pointer whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0",
    variants[options?.variant ?? "primary"],
    sizes[options?.size ?? "md"],
    options?.className
  );

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "primary", size = "md", loading, children, disabled, type = "button", ...props },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={buttonStyles({ variant, size, className })}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  )
);

Button.displayName = "Button";

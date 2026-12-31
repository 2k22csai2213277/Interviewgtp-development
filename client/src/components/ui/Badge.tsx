import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "indigo" | "emerald" | "amber" | "red" | "gray" | "cyan";
}

const tones = {
  indigo:
    "bg-blue-50 text-[#244AD4] border-blue-200 dark:bg-[#1C3265] dark:text-[#ABC2FF] dark:border-[#344F8C]",
  emerald:
    "bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-[#0B2D24] dark:text-emerald-300 dark:border-[#1B5744]",
  amber:
    "bg-amber-50 text-[#A45808] border-amber-200 dark:bg-[#3A280D] dark:text-[#FFCC84] dark:border-[#6B4817]",
  red: "bg-red-50 text-[#C43443] border-red-200 dark:bg-[#3C1B21] dark:text-[#FF989B] dark:border-[#6E2D36]",
  gray: "bg-surface-muted text-muted border-border-default",
  cyan: "bg-[#F0F7FF] text-[#244AD4] border-[#C8D9FA] dark:bg-[#17284E] dark:text-[#ABC2FF] dark:border-[#2F477A]"
};

export const Badge = ({ className, tone = "gray", ...props }: BadgeProps) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
      tones[tone],
      className
    )}
    {...props}
  />
);

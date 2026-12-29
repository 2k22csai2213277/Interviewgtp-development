import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

export const Skeleton = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("animate-pulse rounded-lg bg-slate-200/80 dark:bg-slate-800", className)} {...props} />
);

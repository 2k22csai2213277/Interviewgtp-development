import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { Button, buttonStyles } from "./Button";

type EmptyStateAction =
  | { actionLabel: string; onAction: () => void; actionTo?: never; actionLoading?: boolean }
  | { actionLabel: string; actionTo: string; onAction?: never; actionLoading?: never };

export type EmptyStateProps = EmptyStateAction & {
  icon?: LucideIcon;
  title: string;
  description: string;
  compact?: boolean;
  className?: string;
};

export const EmptyState = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionTo,
  actionLoading = false,
  compact = false,
  className
}: EmptyStateProps) => (
  <div
    className={cn(
      "flex flex-col items-center justify-center rounded-xl border border-dashed border-border-default bg-surface-muted/40 px-4 text-center",
      compact ? "py-6" : "py-10",
      className
    )}
  >
    {Icon ? (
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border-default bg-surface text-muted">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
    ) : null}
    <h3 className="text-sm font-semibold text-ink">{title}</h3>
    <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>
    <div className="mt-4">
      {actionTo ? (
        <Link to={actionTo} className={buttonStyles({ variant: "primary", size: "sm" })}>
          {actionLabel}
        </Link>
      ) : (
        <Button type="button" size="sm" variant="primary" loading={actionLoading} onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  </div>
);

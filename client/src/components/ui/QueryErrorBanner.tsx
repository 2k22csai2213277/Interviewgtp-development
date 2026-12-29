import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "./Button";

interface QueryErrorBannerProps {
  title: string;
  error?: unknown;
  onRetry?: () => void;
}

export const QueryErrorBanner = ({ title, error, onRetry }: QueryErrorBannerProps) => {
  const detail = error instanceof Error && error.message ? error.message : "Please try again.";

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">{title}</p>
          <p className="mt-0.5 text-xs text-red-800 dark:text-red-200">{detail}</p>
        </div>
      </div>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      ) : null}
    </div>
  );
};

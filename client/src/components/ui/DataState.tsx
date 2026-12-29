import type { ReactNode } from "react";
import { EmptyState, type EmptyStateProps } from "./EmptyState";
import { QueryErrorBanner } from "./QueryErrorBanner";
import { Skeleton } from "./Skeleton";

interface DataStateProps {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  errorTitle?: string;
  onRetry?: () => void;
  isEmpty: boolean;
  emptyProps: EmptyStateProps;
  loadingFallback?: ReactNode;
  children: ReactNode;
}

/**
 * Enforces distinct Loading -> Error -> Empty -> Content rendering.
 * A failed request NEVER falls through to the empty state.
 */
export const DataState = ({
  isLoading,
  isError,
  error,
  errorTitle = "Unable to load data",
  onRetry,
  isEmpty,
  emptyProps,
  loadingFallback,
  children
}: DataStateProps) => {
  if (isLoading) {
    return (
      <>
        {loadingFallback ?? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading content">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-3/4" />
          </div>
        )}
      </>
    );
  }

  if (isError) {
    return <QueryErrorBanner title={errorTitle} error={error} onRetry={onRetry} />;
  }

  if (isEmpty) {
    return <EmptyState {...emptyProps} />;
  }

  return <>{children}</>;
};

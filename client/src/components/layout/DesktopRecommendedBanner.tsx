import { useState } from "react";
import { Laptop, X } from "lucide-react";

interface DesktopRecommendedBannerProps {
  feature: string;
  darkSurface?: boolean;
}

export const DesktopRecommendedBanner = ({ feature, darkSurface = false }: DesktopRecommendedBannerProps) => {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div
      role="status"
      data-testid="desktop-recommended-banner"
      className={`mb-3 flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs md:hidden ${
        darkSurface
          ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
          : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <Laptop className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Desktop recommended for {feature}.</strong> Practice questions work fully on mobile, though
          larger screens give more room for code and side-by-side transcripts.
        </span>
      </div>
      <button
        type="button"
        aria-label="Dismiss mobile warning"
        onClick={() => setDismissed(true)}
        className="rounded p-0.5 opacity-80 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

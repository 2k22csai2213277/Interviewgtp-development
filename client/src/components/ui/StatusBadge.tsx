import { Badge } from "./Badge";
import { roundScore } from "../../lib/utils";

interface ScoreBadgeProps {
  score: number | null | undefined;
  className?: string;
}

/**
 * Renders a numeric evaluation score badge.
 * Explicitly treats null / undefined / NaN as "Not scored" (neutral),
 * while a real numeric 0 renders as "0.0%" (red).
 */
export const ScoreBadge = ({ score, className }: ScoreBadgeProps) => {
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return (
      <Badge tone="gray" className={className}>
        Not scored
      </Badge>
    );
  }

  const tone = score >= 80 ? "emerald" : score >= 60 ? "amber" : "red";
  return (
    <Badge tone={tone} className={`font-mono ${className ?? ""}`.trim()}>
      {roundScore(score)}%
    </Badge>
  );
};

interface SessionStatusBadgeProps {
  status: string | null | undefined;
  className?: string;
}

export const SessionStatusBadge = ({ status, className }: SessionStatusBadgeProps) => {
  const normalized = (status ?? "").toLowerCase();

  if (normalized === "completed") {
    return (
      <Badge tone="emerald" className={className}>
        Completed
      </Badge>
    );
  }
  if (normalized === "active") {
    return (
      <Badge tone="indigo" className={className}>
        Active
      </Badge>
    );
  }
  if (normalized === "abandoned") {
    return (
      <Badge tone="gray" className={className}>
        Abandoned
      </Badge>
    );
  }

  const label = normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : "Unknown";
  return (
    <Badge tone="gray" className={className}>
      {label}
    </Badge>
  );
};

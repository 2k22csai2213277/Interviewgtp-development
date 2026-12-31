import { roundScore } from "../../lib/utils";
import { useThemeStore } from "../../store/themeStore";

export const ScoreRing = ({ score, size = 120 }: { score: number | null | undefined; size?: number }) => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const value = Math.max(0, Math.min(100, score ?? 0));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (value / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={radius}
          stroke={resolvedTheme === "dark" ? "#2A3A57" : "#DFE5F0"}
          strokeWidth="10"
          fill="none"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          stroke={
            value >= 80
              ? resolvedTheme === "dark"
                ? "#6DE2B3"
                : "#107453"
              : value >= 60
                ? resolvedTheme === "dark"
                  ? "#FFCC84"
                  : "#A45808"
                : resolvedTheme === "dark"
                  ? "#FF989B"
                  : "#C43443"
          }
          strokeWidth="10"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.4s ease-out" }}
        />
      </svg>
      <span className="absolute font-mono text-2xl font-bold text-slate-900 dark:text-white">
        {roundScore(value)}
      </span>
    </div>
  );
};

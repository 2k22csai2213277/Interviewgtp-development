import { useEffect } from "react";
import { Clock } from "lucide-react";
import { useSessionStore } from "../../store/sessionStore";

const formatTime = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export const TimerBar = ({ current, total }: { current: number; total: number }) => {
  const elapsedSeconds = useSessionStore((state) => state.elapsedSeconds);
  const tick = useSessionStore((state) => state.tick);
  const percent = Math.min(100, (elapsedSeconds / 600) * 100);
  const color = percent > 80 ? "bg-red-500" : percent > 50 ? "bg-amber-500" : "bg-emerald-500";
  const milestoneNote =
    elapsedSeconds >= 480
      ? "Over 8 minutes elapsed on this question."
      : elapsedSeconds >= 300
        ? "5 minutes elapsed on this question."
        : "";

  useEffect(() => {
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [tick]);

  return (
    <div className="rounded-xl border border-border-default bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="timer"
          aria-live="off"
          aria-label={`Elapsed time ${formatTime(elapsedSeconds)}`}
          className="flex items-center gap-2 font-mono text-sm font-semibold text-ink"
        >
          <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          {formatTime(elapsedSeconds)}
        </div>
        <div aria-live="polite" aria-atomic="true" className="text-sm font-semibold text-ink">
          Question {current} of {total}
          {milestoneNote ? <span className="sr-only"> — {milestoneNote}</span> : null}
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Session time progress"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden="true">
        {Array.from({ length: total }).map((_, index) => (
          <span
            key={index}
            className={`h-1.5 flex-1 rounded-full ${index < current ? "bg-blue-600 dark:bg-blue-500" : "bg-surface-muted"}`}
          />
        ))}
      </div>
    </div>
  );
};

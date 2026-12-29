import type { ActivityDay } from "../../services/analytics";
import { formatDate } from "../../lib/utils";

export const StreakCalendar = ({ activity = [] }: { activity?: ActivityDay[] }) => {
  const counts = new Map(activity.map((item) => [item.date, item.count]));
  const today = new Date();
  const totalDays = 26 * 7;

  const days = Array.from({ length: totalDays }).map((_, idx) => {
    const offset = totalDays - 1 - idx;
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const count = counts.get(iso) ?? 0;
    const level = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
    return { iso, count, level };
  });

  const color = (level: number) =>
    [
      "bg-slate-100 dark:bg-slate-800",
      "bg-blue-200 dark:bg-blue-900",
      "bg-blue-400 dark:bg-blue-700",
      "bg-blue-600 dark:bg-blue-500",
      "bg-slate-900 dark:bg-blue-400"
    ][level];

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
          {days.map((day) => (
            <div
              key={day.iso}
              title={`${formatDate(day.iso)}: ${day.count} evaluated answer${day.count === 1 ? "" : "s"}`}
              className={`h-3 w-3 rounded-sm ${color(day.level)}`}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Last 26 weeks of evaluated answers</span>
        <div className="flex items-center gap-1">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span key={level} className={`inline-block h-2.5 w-2.5 rounded-sm ${color(level)}`} />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
};

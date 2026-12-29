import type { Skill } from "../../services/analytics";
import { formatTopic } from "../../lib/utils";

export const SkillHeatmap = ({
  skills = [],
  onTopicClick
}: {
  skills?: Skill[];
  onTopicClick?: (topic: string) => void;
}) => {
  if (!skills.length) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
        No evaluated topics yet. Complete a practice or mock question to populate your skill mastery.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {skills.slice(0, 12).map((skill) => {
        const mastery = Math.max(0, Math.min(100, Number(skill.mastery_score ?? 0)));
        const label = formatTopic(skill.topic);
        return (
          <div
            key={skill.topic}
            className="grid grid-cols-[112px_1fr_44px] items-center gap-3 sm:grid-cols-[140px_1fr_48px]"
          >
            <button
              type="button"
              className="truncate text-left text-sm font-medium text-ink hover:text-accent-text"
              onClick={() => onTopicClick?.(skill.topic)}
            >
              {label}
            </button>
            <button
              type="button"
              onClick={() => onTopicClick?.(skill.topic)}
              aria-label={`Practice ${label} (${mastery.toFixed(0)}% mastery)`}
              className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted text-left"
            >
              <div
                className={`h-full rounded-full transition-all ${
                  mastery >= 80 ? "bg-emerald-500" : mastery >= 60 ? "bg-blue-600" : "bg-amber-500"
                }`}
                style={{ width: `${Math.max(4, mastery)}%` }}
              />
            </button>
            <span className="text-right font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
              {mastery.toFixed(0)}%
            </span>
          </div>
        );
      })}
    </div>
  );
};

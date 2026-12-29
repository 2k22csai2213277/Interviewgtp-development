import { useEffect, useState } from "react";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { companies } from "../../lib/constants";
import type { Difficulty } from "../../types";
import type { QuestionSort } from "../../services/questions";
import type { QUESTION_CATEGORIES } from "../../hooks/useQuestionBank";

export interface FilterDraft {
  category: string;
  difficulty: Difficulty | "all";
  company: string;
  editionOnly: boolean;
  sort: QuestionSort;
}

interface QuestionFilterSheetProps {
  open: boolean;
  onClose: () => void;
  visibleCategories: typeof QUESTION_CATEGORIES;
  currentYear: number;
  initialValues: FilterDraft;
  onApply: (next: FilterDraft) => void;
  onReset: () => void;
}

const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20";

export const QuestionFilterSheet = ({
  open,
  onClose,
  visibleCategories,
  currentYear,
  initialValues,
  onApply,
  onReset
}: QuestionFilterSheetProps) => {
  const [draft, setDraft] = useState<FilterDraft>(initialValues);

  useEffect(() => {
    if (open) setDraft(initialValues);
  }, [open, initialValues]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter questions"
      description="Narrow results by topic, difficulty, company, or sort order."
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            Reset
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              onApply(draft);
              onClose();
            }}
          >
            Apply filters
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <span className="block text-sm font-medium text-ink">Topic</span>
          <div className="flex flex-wrap gap-2">
            {visibleCategories.map((item) => (
              <button
                type="button"
                key={item.value}
                onClick={() => setDraft((prev) => ({ ...prev, category: item.value }))}
                className={`min-h-[40px] whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors ${
                  draft.category === item.value
                    ? "bg-blue-600 text-white"
                    : "bg-surface-muted text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5 text-sm font-medium text-ink">
            <span>Difficulty</span>
            <select
              aria-label="Filter by difficulty (mobile)"
              value={draft.difficulty}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, difficulty: event.target.value as Difficulty | "all" }))
              }
              className={SELECT_CLASS}
            >
              <option value="all">All difficulties</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-ink">
            <span>Sort by</span>
            <select
              aria-label="Sort problems (mobile)"
              value={draft.sort}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, sort: event.target.value as QuestionSort }))
              }
              className={SELECT_CLASS}
            >
              <option value="newest">Newest</option>
              <option value="difficulty">Difficulty</option>
              <option value="avg">Average score</option>
              <option value="attempted">Most attempted</option>
            </select>
          </label>
        </div>

        <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-border-default bg-surface-muted/40 px-3 text-sm text-ink">
          <span>{currentYear} original edition only</span>
          <input
            type="checkbox"
            checked={draft.editionOnly}
            onChange={(event) => setDraft((prev) => ({ ...prev, editionOnly: event.target.checked }))}
            className="h-4 w-4 rounded border-border-default accent-blue-600"
          />
        </label>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-ink">Company</span>
          <div className="flex flex-wrap gap-2">
            {companies.map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => setDraft((prev) => ({ ...prev, company: prev.company === item ? "" : item }))}
                className={`min-h-[38px] whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${
                  draft.company === item
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300"
                    : "border-border-default bg-surface text-muted hover:text-ink"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
};

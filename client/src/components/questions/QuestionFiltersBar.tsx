import { Code2, FileText, Layers, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { QuestionFilterSheet, type FilterDraft } from "./QuestionFilterSheet";
import { companies } from "../../lib/constants";
import type { Difficulty } from "../../types";
import type { QuestionSort } from "../../services/questions";
import type { QUESTION_CATEGORIES, SectionTab } from "../../hooks/useQuestionBank";

interface QuestionFiltersBarProps {
  section: SectionTab;
  onSectionChange: (section: SectionTab) => void;
  visibleCategories: typeof QUESTION_CATEGORIES;
  category: string;
  onCategoryChange: (value: string) => void;
  editionOnly: boolean;
  onEditionOnlyChange: (value: boolean) => void;
  currentYear: number;
  search: string;
  onSearchChange: (value: string) => void;
  difficulty: Difficulty | "all";
  onDifficultyChange: (value: Difficulty | "all") => void;
  sort: QuestionSort;
  onSortChange: (value: QuestionSort) => void;
  company: string;
  onCompanyChange: (value: string) => void;
  onApplyBatchFilters: (next: FilterDraft) => void;
  onClearFilters: () => void;
  activeFilterCount: number;
  hasActiveFilters: boolean;
  mobileFiltersOpen: boolean;
  onMobileFiltersOpenChange: (open: boolean) => void;
}

const SECTION_TABS: Array<{ id: SectionTab; label: string; desc: string; icon: typeof Layers }> = [
  { id: "all", label: "All Questions", desc: "Coding and written combined", icon: Layers },
  { id: "coding", label: "Code Editor Section", desc: "DSA, Frontend & SQL queries", icon: Code2 },
  {
    id: "written",
    label: "Written Answer Section",
    desc: "Design, Behavioral, HR & DB concepts",
    icon: FileText
  }
];

const SELECT_CLASS =
  "hidden h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 md:block";

export const QuestionFiltersBar = (props: QuestionFiltersBarProps) => (
  <div className="space-y-4">
    <div className="grid gap-2.5 sm:grid-cols-3" role="tablist" aria-label="Question format section">
      {SECTION_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = props.section === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => props.onSectionChange(tab.id)}
            className={`flex min-h-[56px] items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active
                ? "border-blue-600 bg-blue-50/80 dark:border-blue-500 dark:bg-blue-950/40"
                : "border-border-default bg-surface hover:bg-surface-muted/60"
            }`}
          >
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                active ? "bg-blue-600 text-white" : "bg-surface-muted text-muted"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-ink">{tab.label}</div>
              <div className="truncate text-xs text-muted">{tab.desc}</div>
            </div>
          </button>
        );
      })}
    </div>

    <div className="space-y-3 rounded-xl border border-border-default bg-surface p-3.5 md:p-4">
      <div className="hidden flex-wrap items-center justify-between gap-2 md:flex">
        <div className="flex flex-wrap gap-1.5">
          {props.visibleCategories.map((item) => (
            <button
              type="button"
              key={item.value}
              onClick={() => props.onCategoryChange(item.value)}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                props.category === item.value
                  ? "bg-blue-600 text-white"
                  : "bg-surface-muted text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => props.onEditionOnlyChange(!props.editionOnly)}
            className={`min-h-[36px] whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              props.editionOnly
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-border-default bg-surface text-ink hover:bg-surface-muted"
            }`}
          >
            {props.editionOnly ? `${props.currentYear} edition only` : `${props.currentYear} original`}
          </button>
          {props.hasActiveFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={props.onClearFilters}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {/* Single responsive search input + mobile filter trigger + desktop selects */}
      <div className="flex items-center gap-2 md:grid md:grid-cols-[1fr_auto_auto] md:gap-3">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            aria-label="Search problems"
            className="h-11 pl-9 md:h-10"
            value={props.search}
            onChange={(event) => props.onSearchChange(event.target.value)}
            placeholder="Search title or topic..."
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 whitespace-nowrap md:hidden"
          onClick={() => props.onMobileFiltersOpenChange(true)}
          aria-expanded={props.mobileFiltersOpen}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Filters
          {props.activeFilterCount > 0 ? (
            <span className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-semibold text-white">
              {props.activeFilterCount}
            </span>
          ) : null}
        </Button>
        <select
          aria-label="Filter by difficulty"
          value={props.difficulty}
          onChange={(event) => props.onDifficultyChange(event.target.value as Difficulty | "all")}
          className={SELECT_CLASS}
        >
          <option value="all">All difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <select
          aria-label="Sort problems"
          value={props.sort}
          onChange={(event) => props.onSortChange(event.target.value as QuestionSort)}
          className={SELECT_CLASS}
        >
          <option value="newest">Newest</option>
          <option value="difficulty">Difficulty</option>
          <option value="avg">Average score</option>
          <option value="attempted">Most attempted</option>
        </select>
      </div>

      <div className="hidden flex-wrap gap-1.5 md:flex">
        {companies.map((item) => (
          <button
            type="button"
            key={item}
            onClick={() => props.onCompanyChange(props.company === item ? "" : item)}
            className={`min-h-[32px] whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              props.company === item
                ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300"
                : "border-border-default bg-surface text-muted hover:bg-surface-muted hover:text-ink"
            }`}
          >
            {item}
          </button>
        ))}
      </div>
    </div>

    <QuestionFilterSheet
      open={props.mobileFiltersOpen}
      onClose={() => props.onMobileFiltersOpenChange(false)}
      visibleCategories={props.visibleCategories}
      currentYear={props.currentYear}
      initialValues={{
        category: props.category,
        difficulty: props.difficulty,
        company: props.company,
        editionOnly: props.editionOnly,
        sort: props.sort
      }}
      onApply={props.onApplyBatchFilters}
      onReset={props.onClearFilters}
    />
  </div>
);

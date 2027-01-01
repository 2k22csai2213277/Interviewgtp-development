import { Link } from "react-router-dom";
import { Code2, FileText, Lock } from "lucide-react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ScoreBadge } from "../ui/StatusBadge";
import { QuestionPagination } from "./QuestionPagination";
import { difficultyText, isCodingQuestion } from "../../hooks/useQuestionBank";
import { formatTopic } from "../../lib/utils";
import type { QuestionListMeta } from "../../services/questions";
import type { Question, SessionMode } from "../../types";

const getVisibleTags = (question: Question) =>
  (question.tags ?? []).filter((tag) => !tag.startsWith("edition-") && tag !== "curated").slice(0, 3);

const getEditionLabel = (question: Question) =>
  (question.tags ?? []).find((t) => t.startsWith("edition-"))?.replace("edition-", "");

const LaunchButton = ({
  question,
  coding,
  loading,
  mobile,
  onLaunch
}: {
  question: Question;
  coding: boolean;
  loading: boolean;
  mobile?: boolean;
  onLaunch: (q: Question) => void;
}) => (
  <Button
    type="button"
    size="sm"
    variant={coding ? "primary" : "outline"}
    className={`whitespace-nowrap ${mobile ? "min-h-[40px] shrink-0" : ""}`}
    loading={loading}
    title="Start session in a new tab"
    onClick={() => onLaunch(question)}
  >
    {coding ? (
      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
    ) : (
      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
    )}
    {coding ? "Solve" : "Practice"}
  </Button>
);

interface QuestionTableProps {
  questions: Question[];
  meta: QuestionListMeta;
  isFetching: boolean;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  launchingId: string | null;
  creatingSession: boolean;
  onLaunch: (q: Question, mode?: SessionMode) => void;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

export const QuestionTable = ({
  questions,
  meta,
  isFetching,
  page,
  pageSize,
  totalCount,
  totalPages,
  launchingId,
  creatingSession,
  onLaunch,
  onPageChange,
  onPageSizeChange
}: QuestionTableProps) => {
  return (
    <div className="overflow-hidden rounded-xl border border-border-default bg-surface">
      <ul
        className={`divide-y divide-border-default md:hidden ${isFetching ? "opacity-75 transition-opacity" : ""}`}
        aria-label="Questions list"
      >
        {questions.map((question) => {
          const coding = isCodingQuestion(question);
          const edition = getEditionLabel(question);
          const companies = question.company_tags ?? [];
          return (
            <li key={question.id} className="space-y-2.5 p-4">
              <div className="flex items-start justify-between gap-2">
                <Link
                  to={`/questions/${question.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open question in a new tab"
                  className="min-w-0 text-left text-sm font-semibold text-ink hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:text-blue-400"
                >
                  {question.title}
                </Link>
                {question.is_premium ? (
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Premium problem" />
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={coding ? "indigo" : "cyan"} className="whitespace-nowrap">
                  {coding ? "Code IDE" : "Written"}
                </Badge>
                <Badge tone="gray" className="whitespace-nowrap">
                  {question.categories?.name ?? "General"}
                </Badge>
                <span className={`text-xs font-semibold capitalize ${difficultyText(question.difficulty)}`}>
                  {question.difficulty}
                </span>
                {edition ? (
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    {edition}
                  </span>
                ) : null}
                {meta.hasScores ? (
                  <ScoreBadge score={question.attempt_count ? question.avg_score : null} />
                ) : null}
              </div>

              {meta.hasCompanies && companies.length > 0 ? (
                <p className="text-xs text-muted">Asked at: {companies.slice(0, 3).join(", ")}</p>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {getVisibleTags(question).map((tag) => (
                    <span key={tag} className="rounded bg-surface-muted px-2 py-0.5 text-[11px] text-muted">
                      {formatTopic(tag)}
                    </span>
                  ))}
                </div>
                <LaunchButton
                  question={question}
                  coding={coding}
                  mobile
                  loading={creatingSession && launchingId === question.id}
                  onLaunch={onLaunch}
                />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-medium text-muted">
            <tr>
              <th className="w-12 px-4 py-3">#</th>
              <th className="px-4 py-3">Problem</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Format</th>
              <th className="px-4 py-3">Difficulty</th>
              {meta.hasCompanies ? <th className="px-4 py-3">Companies</th> : null}
              {meta.hasScores ? <th className="px-4 py-3">Average score</th> : null}
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody
            className={`divide-y divide-border-default ${isFetching ? "opacity-75 transition-opacity" : ""}`}
          >
            {questions.map((question, index) => {
              const coding = isCodingQuestion(question);
              const edition = getEditionLabel(question);
              return (
                <tr key={question.id} className="transition-colors hover:bg-surface-muted/40">
                  <td className="px-4 py-3.5 font-mono text-xs text-muted">
                    {(page - 1) * pageSize + index + 1}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-start gap-2">
                      <Link
                        to={`/questions/${question.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open question in a new tab"
                        className="text-left font-semibold text-ink hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:text-blue-400"
                      >
                        {question.title}
                        {edition ? (
                          <span className="ml-2 inline-block rounded bg-blue-50 px-1.5 py-0.5 align-middle font-mono text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            {edition}
                          </span>
                        ) : null}
                      </Link>
                      {question.is_premium ? (
                        <Lock
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500"
                          aria-label="Premium problem"
                        />
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {getVisibleTags(question).map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-surface-muted px-1.5 py-0.5 text-[11px] text-muted"
                        >
                          {formatTopic(tag)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone="gray" className="whitespace-nowrap">
                      {question.categories?.name ?? "General"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={coding ? "indigo" : "cyan"} className="whitespace-nowrap">
                      {coding ? "Code IDE" : "Written"}
                    </Badge>
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-3.5 text-xs font-semibold capitalize ${difficultyText(question.difficulty)}`}
                  >
                    {question.difficulty}
                  </td>
                  {meta.hasCompanies ? (
                    <td className="px-4 py-3.5 text-xs text-muted">
                      {(question.company_tags ?? []).slice(0, 2).join(", ") || "—"}
                    </td>
                  ) : null}
                  {meta.hasScores ? (
                    <td className="px-4 py-3.5">
                      <ScoreBadge score={question.attempt_count ? question.avg_score : null} />
                    </td>
                  ) : null}
                  <td className="px-4 py-3.5 text-right">
                    <LaunchButton
                      question={question}
                      coding={coding}
                      loading={creatingSession && launchingId === question.id}
                      onLaunch={onLaunch}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <QuestionPagination
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        totalPages={totalPages}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </div>
  );
};

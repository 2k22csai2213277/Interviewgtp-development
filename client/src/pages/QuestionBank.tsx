import { useAuthStore } from "../store/authStore";
import { Calendar, SearchX } from "lucide-react";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { DataState } from "../components/ui/DataState";
import { Skeleton } from "../components/ui/Skeleton";
import { QuestionFiltersBar } from "../components/questions/QuestionFiltersBar";
import { QuestionTable } from "../components/questions/QuestionTable";
import { QuestionDetailModal } from "../components/questions/QuestionDetailModal";
import { useQuestionBank } from "../hooks/useQuestionBank";

export default function QuestionBank() {
  const viewer = useAuthStore((state) => state.session?.user.id);
  return <QuestionBankContent key={viewer} />;
}

function QuestionBankContent() {
  const bank = useQuestionBank();
  const editionCount = bank.editionQuery.data?.count;

  return (
    <PageWrapper className="bg-canvas">
      <PageContainer className="space-y-5">
        <PageHeader
          title="Question Bank"
          description={
            bank.resumeOnly
              ? "Only you can see questions from your resume interviews."
              : bank.query.isLoading
                ? "Loading curated coding and written interview questions…"
                : bank.query.isError
                  ? "Couldn't load the question list. Please try again."
                  : `${bank.totalCount} ${bank.totalCount === 1 ? "question" : "questions"} across coding and written rounds.`
          }
          actions={
            !bank.resumeOnly && typeof editionCount === "number" && editionCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-medium text-muted">
                <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                {bank.currentYear} edition · {editionCount} original
              </span>
            ) : null
          }
        />

        <div className="flex gap-2" role="group" aria-label="Question source">
          {["Public bank", "My resume"].map((label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={bank.resumeOnly === (index === 1)}
              className="rounded-lg border border-border-default px-4 py-2 text-sm font-medium text-ink aria-pressed:bg-indigo-600 aria-pressed:text-white"
              onClick={() => bank.switchScope(index === 1)}
            >
              {label}
            </button>
          ))}
        </div>
        <QuestionFiltersBar
          section={bank.section}
          onSectionChange={bank.handleSectionChange}
          visibleCategories={bank.visibleCategories}
          category={bank.category}
          onCategoryChange={bank.setCategory}
          editionOnly={bank.editionOnly}
          onEditionOnlyChange={bank.setEditionOnly}
          currentYear={bank.currentYear}
          search={bank.search}
          onSearchChange={bank.setSearch}
          difficulty={bank.difficulty}
          onDifficultyChange={bank.setDifficulty}
          sort={bank.sort}
          onSortChange={bank.setSort}
          company={bank.company}
          onCompanyChange={bank.setCompany}
          onApplyBatchFilters={bank.applyBatchFilters}
          onClearFilters={bank.clearFilters}
          activeFilterCount={bank.activeFilterCount}
          hasActiveFilters={bank.hasActiveFilters}
          mobileFiltersOpen={bank.mobileFiltersOpen}
          onMobileFiltersOpenChange={bank.setMobileFiltersOpen}
        />

        <DataState
          isLoading={bank.query.isLoading}
          isError={bank.query.isError}
          error={bank.query.error}
          errorTitle="Unable to load questions"
          onRetry={() => void bank.query.refetch()}
          isEmpty={bank.questions.length === 0}
          loadingFallback={
            <div
              className="space-y-3 rounded-xl border border-border-default bg-surface p-5"
              aria-busy="true"
            >
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          }
          emptyProps={
            bank.hasActiveFilters
              ? {
                  icon: SearchX,
                  title: "No matching questions",
                  description: "Try removing a filter or widening your search term.",
                  actionLabel: "Clear filters",
                  onAction: bank.clearFilters
                }
              : {
                  icon: SearchX,
                  title: "No questions available",
                  description: bank.resumeOnly
                    ? "Start a resume interview to generate your private questions."
                    : "Questions will appear here once published.",
                  actionLabel: "Back to overview",
                  actionTo: "/dashboard"
                }
          }
        >
          <QuestionTable
            questions={bank.questions}
            meta={bank.meta}
            isFetching={bank.query.isFetching}
            page={bank.page}
            pageSize={bank.pageSize}
            totalCount={bank.totalCount}
            totalPages={bank.totalPages}
            launchingId={bank.launchingId}
            creatingSession={bank.creatingSession}
            onSelect={bank.setSelected}
            onLaunch={bank.launchQuestion}
            onPageChange={bank.setPage}
            onPageSizeChange={bank.setPageSize}
          />
        </DataState>

        <QuestionDetailModal
          question={bank.selected}
          launchingId={bank.launchingId}
          creatingSession={bank.creatingSession}
          onClose={() => bank.setSelected(null)}
          onLaunch={bank.launchQuestion}
        />
      </PageContainer>
    </PageWrapper>
  );
}

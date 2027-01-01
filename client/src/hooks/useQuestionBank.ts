import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import toast from "react-hot-toast";
import { useSession } from "./useSession";
import {
  questionsService,
  type QuestionFilters,
  type QuestionListMeta,
  type QuestionSort
} from "../services/questions";
import { classifyQuestionFormat, getQuestionFormat } from "../lib/questionFormat";
import type { Difficulty, Question, SessionMode } from "../types";

export type SectionTab = "all" | "coding" | "written";

const VALID_SECTIONS = new Set<SectionTab>(["all", "coding", "written"]);
const VALID_DIFFICULTIES = new Set<Difficulty | "all">(["all", "easy", "medium", "hard"]);
const VALID_SORTS = new Set<QuestionSort>(["newest", "difficulty", "avg", "attempted"]);
const VALID_PAGE_SIZES = new Set<number>([10, 20, 30, 50]);

export const QUESTION_CATEGORIES = [
  { value: "all", label: "All topics", section: "all" as const },
  { value: "dsa", label: "DSA", section: "coding" as const },
  { value: "frontend", label: "Frontend", section: "coding" as const },
  { value: "database", label: "Database & SQL", section: "all" as const },
  { value: "system-design", label: "System Design", section: "written" as const },
  { value: "behavioral", label: "Behavioral", section: "written" as const },
  { value: "hr", label: "HR", section: "written" as const }
];

export const isCodingQuestion = (question: Question): boolean => getQuestionFormat(question) === "coding";

export const difficultyText = (difficulty: Difficulty) => {
  if (difficulty === "easy") return "text-emerald-700 dark:text-emerald-400";
  if (difficulty === "medium") return "text-amber-700 dark:text-amber-400";
  return "text-red-700 dark:text-red-400";
};

const parseIntParam = (raw: string | null, fallback: number) => {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : fallback;
};

export const useQuestionBank = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { createSession } = useSession();

  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const inFlightRef = useRef(false);

  const resumeOnly = searchParams.get("scope") === "resume";
  const viewer = useAuthStore((state) => state.session?.user.id);
  const rawSection = searchParams.get("section") as SectionTab | null;
  const section: SectionTab = rawSection && VALID_SECTIONS.has(rawSection) ? rawSection : "all";
  const category = searchParams.get("category") || "all";
  const rawDifficulty = searchParams.get("difficulty") as Difficulty | "all" | null;
  const difficulty: Difficulty | "all" =
    rawDifficulty && VALID_DIFFICULTIES.has(rawDifficulty) ? rawDifficulty : "all";
  const company = searchParams.get("company") || "";
  const editionOnly = searchParams.get("edition") === "1";
  const search = searchParams.get("q") || "";
  const rawSort = searchParams.get("sort") as QuestionSort | null;
  const sort: QuestionSort = rawSort && VALID_SORTS.has(rawSort) ? rawSort : "newest";
  const page = parseIntParam(searchParams.get("page"), 1);
  const rawSize = parseIntParam(searchParams.get("pageSize"), 20);
  const pageSize = VALID_PAGE_SIZES.has(rawSize) ? rawSize : 20;

  const updateParams = useCallback(
    (patch: Record<string, string | null | undefined>, resetPage = false) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (!v) next.delete(k);
            else next.set(k, v);
          }
          if (resetPage) next.delete("page");
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const editionQuery = useQuery({
    queryKey: ["questions", "edition"],
    queryFn: questionsService.edition,
    staleTime: 5 * 60 * 1000
  });
  const currentYear = editionQuery.data?.currentYear ?? new Date().getUTCFullYear();

  const visibleCategories = useMemo(
    () =>
      QUESTION_CATEGORIES.filter(
        (item) =>
          item.value === "all" || item.section === "all" || section === "all" || item.section === section
      ),
    [section]
  );

  const handleSectionChange = useCallback(
    (nextSection: SectionTab) => {
      const patch: Record<string, string | null> = { section: nextSection === "all" ? null : nextSection };
      if (nextSection !== "all") {
        const activeCat = QUESTION_CATEGORIES.find((c) => c.value === category);
        if (activeCat && activeCat.section !== "all" && activeCat.section !== nextSection) {
          patch.category = null;
        }
      }
      updateParams(patch, true);
    },
    [category, updateParams]
  );

  const applyBatchFilters = useCallback(
    (next: {
      category: string;
      difficulty: Difficulty | "all";
      company: string;
      editionOnly: boolean;
      sort: QuestionSort;
    }) =>
      updateParams(
        {
          category: next.category === "all" ? null : next.category,
          difficulty: next.difficulty === "all" ? null : next.difficulty,
          company: next.company || null,
          edition: next.editionOnly ? "1" : null,
          sort: next.sort === "newest" ? null : next.sort
        },
        true
      ),
    [updateParams]
  );

  const clearFilters = useCallback(
    () =>
      updateParams(
        {
          section: null,
          category: null,
          difficulty: null,
          company: null,
          edition: null,
          q: null,
          sort: null
        },
        true
      ),
    [updateParams]
  );

  const filters: QuestionFilters = useMemo(
    () => ({
      scope: resumeOnly ? "resume" : undefined,
      section: section === "all" ? undefined : section,
      category: category === "all" ? undefined : category,
      difficulty: difficulty === "all" ? undefined : difficulty,
      company: company || undefined,
      edition: editionOnly ? String(currentYear) : undefined,
      search: search.trim() || undefined,
      sort,
      limit: pageSize,
      cursor: (page - 1) * pageSize
    }),
    [
      resumeOnly,
      section,
      category,
      difficulty,
      company,
      editionOnly,
      currentYear,
      search,
      sort,
      pageSize,
      page
    ]
  );

  const query = useQuery({
    queryKey: ["questions", "list", viewer, filters],
    queryFn: () => questionsService.list(filters),
    refetchOnWindowFocus: false,
    staleTime: resumeOnly ? 0 : 30_000
  });

  const questions = useMemo(
    () =>
      (query.data?.questions ?? []).map((q) => ({
        ...q,
        format: q.format ?? classifyQuestionFormat(q)
      })),
    [query.data?.questions]
  );

  const meta: QuestionListMeta = useMemo(
    () =>
      query.data?.meta ?? {
        hasCompanies: questions.some((q) => (q.company_tags?.length ?? 0) > 0),
        hasScores: questions.some((q) => Number(q.attempt_count ?? 0) > 0)
      },
    [query.data?.meta, questions]
  );

  const launchQuestion = useCallback(
    (question: Question, modeOverride?: SessionMode) => {
      if (inFlightRef.current || createSession.isPending) return;
      const mode: SessionMode =
        modeOverride ?? (getQuestionFormat(question) === "coding" ? "code" : "practice");
      // Open synchronously during the user gesture, before session creation awaits the API.
      const tab = window.open("about:blank", "_blank");
      if (!tab) {
        toast.error("Allow pop-ups to start a session in a new tab.");
        return;
      }
      tab.opener = null;
      tab.document.title = "Starting session";
      tab.document.body.textContent = "Starting your session...";
      inFlightRef.current = true;
      setLaunchingId(question.id);
      createSession.mutate(
        { mode, questionId: question.id, questionCount: 1, difficultyFilter: question.difficulty },
        {
          onSuccess: ({ session }) => {
            if (!tab.closed) tab.location.replace(`/session/${session.id}`);
          },
          onError: (error) => {
            tab.close();
            toast.error(error instanceof Error ? error.message : "Unable to start session");
          },
          onSettled: () => {
            inFlightRef.current = false;
            setLaunchingId(null);
          }
        }
      );
    },
    [createSession]
  );

  const activeFilterCount =
    Number(category !== "all") +
    Number(difficulty !== "all") +
    Number(Boolean(company)) +
    Number(editionOnly) +
    Number(sort !== "newest");

  const totalCount = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    section,
    resumeOnly,
    switchScope: (personal: boolean) => {
      setSearchParams(personal ? { scope: "resume" } : {});
    },
    handleSectionChange,
    category,
    setCategory: (v: string) => updateParams({ category: v === "all" ? null : v }, true),
    difficulty,
    setDifficulty: (v: Difficulty | "all") => updateParams({ difficulty: v === "all" ? null : v }, true),
    company,
    setCompany: (v: string) => updateParams({ company: v || null }, true),
    editionOnly,
    setEditionOnly: (v: boolean) => updateParams({ edition: v ? "1" : null }, true),
    search,
    setSearch: (v: string) => updateParams({ q: v || null }, true),
    sort,
    setSort: (v: QuestionSort) => updateParams({ sort: v === "newest" ? null : v }, true),
    applyBatchFilters,
    clearFilters,
    activeFilterCount,
    hasActiveFilters: activeFilterCount > 0 || section !== "all" || Boolean(search.trim()),
    mobileFiltersOpen,
    setMobileFiltersOpen,
    page: Math.min(page, totalPages),
    setPage: (p: number) => updateParams({ page: p <= 1 ? null : String(p) }),
    pageSize,
    setPageSize: (s: number) => updateParams({ pageSize: s === 20 ? null : String(s) }, true),
    launchingId,
    creatingSession: createSession.isPending,
    editionQuery,
    currentYear,
    visibleCategories,
    query,
    questions,
    meta,
    launchQuestion,
    totalCount,
    totalPages
  };
};

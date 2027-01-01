import { supabase } from "./client";
import { classifyQuestionFormat, type QuestionFormat } from "../../lib/questionFormat";

export interface QuestionFilters {
  resumeOwnerId?: string;
  category?: string;
  section?: QuestionFormat;
  difficulty?: string;
  company?: string;
  topic?: string;
  edition?: string;
  search?: string;
  sort?: "newest" | "difficulty" | "avg" | "attempted";
  includeExpectedAnswer?: boolean;
  limit: number;
  cursor: number;
}

export interface QuestionListMeta {
  hasCompanies: boolean;
  hasScores: boolean;
}

const QUESTION_LIST_FIELDS_BASE =
  "id, category_id, title, body, difficulty, tags, company_tags, estimated_minutes, avg_score, attempt_count, hint, is_premium, created_at, categories(name, slug, color, icon)";
const QUESTION_LIST_FIELDS_WITH_ANSWER = `${QUESTION_LIST_FIELDS_BASE}, expected_answer`;

const DIFFICULTY_RANK: Record<string, number> = {
  easy: 1,
  medium: 2,
  hard: 3
};

let categoryMapCache: { map: Map<string, string>; expiresAt: number } | null = null;

const getCategorySlugMap = async (): Promise<Map<string, string>> => {
  if (categoryMapCache && Date.now() < categoryMapCache.expiresAt) {
    return categoryMapCache.map;
  }
  const { data } = await supabase.from("categories").select("id, slug");
  const map = new Map((data ?? []).map((row) => [row.slug, row.id]));
  categoryMapCache = { map, expiresAt: Date.now() + 10 * 60_000 };
  return map;
};

type RawQuestionRow = {
  id: string;
  title?: string | null;
  body?: string | null;
  difficulty?: string | null;
  company_tags?: string[] | null;
  avg_score?: number | null;
  attempt_count?: number | null;
  created_at?: string | null;
  categories?: {
    name?: string | null;
    slug?: string | null;
    color?: string | null;
    icon?: string | null;
  } | null;
  [key: string]: unknown;
};

export const listQuestions = async (filters: QuestionFilters) => {
  const selectFields = filters.includeExpectedAnswer
    ? QUESTION_LIST_FIELDS_WITH_ANSWER
    : QUESTION_LIST_FIELDS_BASE;

  let query = supabase
    .from("questions")
    .select(selectFields)
    .order("created_at", { ascending: false })
    .order("id");
  query = filters.resumeOwnerId
    ? query.eq("is_resume_question", true).eq("owner_user_id", filters.resumeOwnerId)
    : query.eq("is_published", true);

  if (filters.category) {
    const slugMap = await getCategorySlugMap();
    const catId = slugMap.get(filters.category);
    if (catId) {
      query = query.eq("category_id", catId);
    } else {
      return {
        data: [] as Array<RawQuestionRow & { format: QuestionFormat }>,
        error: null,
        count: 0,
        meta: { hasCompanies: false, hasScores: false } satisfies QuestionListMeta
      };
    }
  }

  if (filters.difficulty) {
    query = query.eq("difficulty", filters.difficulty);
  }

  if (filters.company) {
    query = query.contains("company_tags", [filters.company]);
  }

  if (filters.topic) {
    const topic = filters.topic.trim().toLowerCase();
    query = query.overlaps("tags", [topic, topic.replace(/\s+/g, "-")]);
  }

  if (filters.edition) {
    const editionTag = filters.edition.startsWith("edition-")
      ? filters.edition
      : `edition-${filters.edition}`;
    query = query.contains("tags", [editionTag]);
  }

  if (filters.search) {
    const term = filters.search.replace(/[,()*%\\]/g, " ").trim();
    if (term) {
      query = query.or(`title.ilike.%${term}%,body.ilike.%${term}%`);
    }
  }

  const { data, error } = await query;
  if (error) {
    return {
      data: null,
      error,
      count: 0,
      meta: { hasCompanies: false, hasScores: false } satisfies QuestionListMeta
    };
  }

  const rows = ((data ?? []) as unknown as RawQuestionRow[]).map((row) => ({
    ...row,
    format: classifyQuestionFormat(row)
  }));

  const filtered = filters.section ? rows.filter((row) => row.format === filters.section) : rows;

  const sortMode = filters.sort ?? "newest";
  const sorted = [...filtered].sort((a, b) => {
    if (sortMode === "avg") {
      const aScore = Number(a.attempt_count ?? 0) > 0 && a.avg_score != null ? Number(a.avg_score) : -1;
      const bScore = Number(b.attempt_count ?? 0) > 0 && b.avg_score != null ? Number(b.avg_score) : -1;
      if (bScore !== aScore) return bScore - aScore;
    }
    if (sortMode === "attempted") return Number(b.attempt_count ?? 0) - Number(a.attempt_count ?? 0);
    if (sortMode === "difficulty") {
      return (
        (DIFFICULTY_RANK[String(a.difficulty ?? "")] ?? 99) -
        (DIFFICULTY_RANK[String(b.difficulty ?? "")] ?? 99)
      );
    }
    return new Date(String(b.created_at ?? 0)).getTime() - new Date(String(a.created_at ?? 0)).getTime();
  });

  // Compute column-visibility metadata across the FULL filtered result set, not just the current page.
  const meta: QuestionListMeta = {
    hasCompanies: sorted.some((row) => Array.isArray(row.company_tags) && row.company_tags.length > 0),
    hasScores: sorted.some((row) => Number(row.attempt_count ?? 0) > 0)
  };

  const from = filters.cursor;
  const paged = sorted.slice(from, from + filters.limit);

  return {
    data: paged,
    error: null,
    count: sorted.length,
    meta
  };
};

export const getQuestionById = async (id: string, userId: string) =>
  supabase
    .from("questions")
    .select(`${QUESTION_LIST_FIELDS_WITH_ANSWER}, model_answer_summary`)
    .eq("id", id)
    .or(`is_published.eq.true,and(is_resume_question.eq.true,owner_user_id.eq.${userId})`)
    .single();

export const getDailyQuestions = async () =>
  supabase
    .from("questions")
    .select(QUESTION_LIST_FIELDS_WITH_ANSWER)
    .eq("is_published", true)
    .order("attempt_count", { ascending: true })
    .limit(5);

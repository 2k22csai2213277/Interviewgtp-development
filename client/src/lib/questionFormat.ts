export type QuestionFormat = "coding" | "written";

const SQL_QUERY_PROMPT_PATTERN =
  /\bwrite\s+(?:a|an|the)?\s*(?:[\w-]+\s+){0,4}sql\s+quer(?:y|ies)\b|\bwrite\s+(?:a|an|the)?\s*(?:select|with|recursive|update|delete|insert)\b|\bwrite\s+(?:a|an)\s+query\b|\bimplement\s+(?:a|an|the)?\s*(?:[\w-]+\s+){0,3}(?:alternative|solution|query|pagination)\b/i;

export interface ClassifiableQuestion {
  title?: string | null;
  body?: string | null;
  categorySlug?: string | null;
  categories?: { slug?: string | null } | null;
  format?: QuestionFormat | null;
}

/**
 * Shared classification rule (mirrored identically in server/src/lib/questionFormat.ts):
 * - DSA & Frontend default to "coding".
 * - Database questions default to "written" unless they explicitly ask the user to write a SQL query.
 * - System Design, Behavioral, HR, Domain, and anything else default to "written".
 */
export const classifyQuestionFormat = (question: ClassifiableQuestion): QuestionFormat => {
  const slug = (question.categories?.slug ?? question.categorySlug ?? "").trim().toLowerCase();
  if (slug === "dsa" || slug === "frontend") {
    return "coding";
  }
  if (slug === "database") {
    const text = `${question.title ?? ""}\n${question.body ?? ""}`;
    return SQL_QUERY_PROMPT_PATTERN.test(text) ? "coding" : "written";
  }
  return "written";
};

export const getQuestionFormat = (question: ClassifiableQuestion): QuestionFormat =>
  question.format === "coding" || question.format === "written"
    ? question.format
    : classifyQuestionFormat(question);

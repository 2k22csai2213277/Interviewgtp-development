type ClassValue = string | false | null | undefined;

export const cn = (...inputs: ClassValue[]) => inputs.filter(Boolean).join(" ");

export const roundScore = (score: number | null | undefined) =>
  typeof score === "number" && Number.isFinite(score) ? score.toFixed(1) : "0.0";

export const scoreColor = (score: number | null | undefined) => {
  const value = score ?? 0;
  if (value >= 80)
    return "text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800";
  if (value >= 60)
    return "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800";
  return "text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-800";
};

export const initials = (name?: string | null) =>
  (name ?? "IG")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "IG";

const TOPIC_ACRONYMS: Record<string, string> = {
  dsa: "DSA",
  sql: "SQL",
  hr: "HR",
  api: "API",
  apis: "APIs",
  dp: "Dynamic Programming",
  oop: "OOP",
  ui: "UI",
  css: "CSS",
  html: "HTML",
  js: "JavaScript",
  ts: "TypeScript",
  cpp: "C++",
  db: "Database",
  acid: "ACID",
  cap: "CAP",
  orm: "ORM",
  rest: "REST",
  http: "HTTP",
  aws: "AWS",
  cte: "CTE",
  ctes: "CTEs",
  ci: "CI",
  cd: "CD"
};

export const formatTopic = (topic: string | null | undefined): string => {
  if (!topic) return "General";
  const trimmed = topic.trim();
  if (!trimmed) return "General";
  const lower = trimmed.toLowerCase();
  if (TOPIC_ACRONYMS[lower]) return TOPIC_ACRONYMS[lower];
  return trimmed
    .replace(/[-_]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const wLower = word.toLowerCase();
      if (TOPIC_ACRONYMS[wLower]) return TOPIC_ACRONYMS[wLower];
      return wLower.charAt(0).toUpperCase() + wLower.slice(1);
    })
    .join(" ");
};

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric"
});

export const formatDate = (value: string | Date | null | undefined): string => {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return DATE_FORMATTER.format(date);
};

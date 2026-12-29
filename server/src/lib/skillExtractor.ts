interface SkillRule {
  canonical: string;
  aliases: string[];
}

const SKILL_RULES: SkillRule[] = [
  { canonical: "react", aliases: ["react", "reactjs", "react.js"] },
  { canonical: "typescript", aliases: ["typescript", "ts"] },
  { canonical: "javascript", aliases: ["javascript", "ecmascript", "js"] },
  { canonical: "node", aliases: ["node", "nodejs", "node.js"] },
  { canonical: "postgres", aliases: ["postgres", "postgresql"] },
  { canonical: "mysql", aliases: ["mysql"] },
  { canonical: "mongodb", aliases: ["mongodb", "mongo"] },
  { canonical: "redis", aliases: ["redis"] },
  { canonical: "system design", aliases: ["system design", "distributed systems"] },
  { canonical: "sql", aliases: ["sql", "ansi sql", "t-sql", "pl/sql"] },
  { canonical: "aws", aliases: ["aws", "amazon web services"] },
  { canonical: "docker", aliases: ["docker"] },
  { canonical: "kubernetes", aliases: ["kubernetes", "k8s"] },
  { canonical: "graphql", aliases: ["graphql"] },
  { canonical: "python", aliases: ["python"] },
  { canonical: "java", aliases: ["java"] },
  { canonical: "go", aliases: ["go", "golang"] },
  { canonical: "ruby", aliases: ["ruby"] },
  { canonical: "rails", aliases: ["rails", "ruby on rails"] }
];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const compileAliasMatcher = (alias: string): RegExp => {
  const escaped = escapeRegex(alias);
  // Strict alphanumeric/dot/plus/hash boundary so "google" never matches "go" and "javascript" never matches "java".
  return new RegExp(`(?<![a-z0-9+.#-])${escaped}(?![a-z0-9+.#-])`, "i");
};

const COMPILED_RULES = SKILL_RULES.map((rule) => ({
  canonical: rule.canonical,
  matchers: rule.aliases.map(compileAliasMatcher)
}));

export const extractResumeSkills = (text: string): string[] => {
  if (!text.trim()) return ["communication", "problem-solving"];
  const normalized = text.slice(0, 30_000);
  const found: string[] = [];

  for (const rule of COMPILED_RULES) {
    if (rule.matchers.some((rx) => rx.test(normalized))) {
      found.push(rule.canonical);
    }
  }

  return found.length ? found : ["communication", "problem-solving"];
};

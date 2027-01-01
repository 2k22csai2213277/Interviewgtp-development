import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyQuestionFormat } from "../src/lib/questionFormat";

const mockRows = vi.hoisted(() => ({ current: [] as Array<Record<string, unknown>> }));
const mockCategories = vi.hoisted(() => ({
  current: [
    { id: "cat-dsa", slug: "dsa" },
    { id: "cat-fe", slug: "frontend" },
    { id: "cat-db", slug: "database" },
    { id: "cat-sd", slug: "system-design" }
  ]
}));

vi.mock("../src/services/supabase/client", () => {
  const buildQuery = (table: string) => {
    let rows = table === "categories" ? [...mockCategories.current] : [...mockRows.current];

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        if (col === "is_published" && val === true) {
          rows = rows.filter((r) => r.is_published !== false);
        } else {
          rows = rows.filter((r) => r[col] === val);
        }
        return builder;
      },
      contains: (col: string, vals: string[]) => {
        rows = rows.filter((r) => {
          const arr = Array.isArray(r[col]) ? (r[col] as string[]) : [];
          return vals.every((v) => arr.includes(v));
        });
        return builder;
      },
      overlaps: (col: string, vals: string[]) => {
        rows = rows.filter((r) => {
          const arr = Array.isArray(r[col]) ? (r[col] as string[]) : [];
          return vals.some((v) => arr.includes(v));
        });
        return builder;
      },
      or: (expr: string) => {
        const match = expr.match(/ilike\.%([^%]+)%/i);
        if (match) {
          const needle = match[1].toLowerCase();
          rows = rows.filter(
            (r) =>
              String(r.title ?? "")
                .toLowerCase()
                .includes(needle) ||
              String(r.body ?? "")
                .toLowerCase()
                .includes(needle)
          );
        }
        return builder;
      },
      order: () => builder,
      then: (resolve: (val: unknown) => unknown) => Promise.resolve(resolve({ data: rows, error: null }))
    };
    return builder;
  };

  return {
    supabase: {
      from: (table: string) => buildQuery(table)
    }
  };
});

import { listQuestions } from "../src/services/supabase/questions";

describe("Phase 4: shared question format classification and listQuestions", () => {
  beforeEach(() => {
    mockRows.current = [];
  });

  it("classifies DSA and frontend as coding, system design and behavioral as written", () => {
    expect(classifyQuestionFormat({ categories: { slug: "dsa" }, title: "Two Sum" })).toBe("coding");
    expect(classifyQuestionFormat({ categories: { slug: "frontend" }, title: "Debounce" })).toBe("coding");
    expect(
      classifyQuestionFormat({ categories: { slug: "system-design" }, title: "Design a URL Shortener" })
    ).toBe("written");
    expect(
      classifyQuestionFormat({ categories: { slug: "behavioral" }, title: "Tell me about a conflict" })
    ).toBe("written");
  });

  it("classifies database questions as coding only when explicitly asking to write a SQL query", () => {
    // Explicit SQL query prompts -> coding
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "SQL: Recursive CTEs for Graph Traversal and Cycle Detection",
        body: "Write a recursive SQL query using a CTE to traverse a graph and detect cycles."
      })
    ).toBe("coding");
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "SQL: Query Optimization with Window Functions and CTEs",
        body: "Write a complex SQL query using Common Table Expressions and window functions."
      })
    ).toBe("coding");

    // Conceptual database questions -> written
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "ACID Properties",
        body: "Explain atomicity, consistency, isolation, and durability."
      })
    ).toBe("written");
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "SQL: Explain the difference between a clustered and a non-clustered index.",
        body: "Compare storage layout and lookup speed."
      })
    ).toBe("written");

    // Keyset vs. Offset Pagination asks to implement a stable alternative -> coding (per user decision)
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "Keyset vs. Offset Pagination Under Live Writes",
        body: "Users complain about duplicate or skipped rows when paging through an active feed using SQL OFFSET/LIMIT. Explain why this happens and implement a stable alternative."
      })
    ).toBe("coding");

    // Index Design for Composite Keys stays written (per user decision)
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "SQL: Index Design for Composite Keys and Cardinality",
        body: "When designing a composite index on a table with columns (tenant_id, status, created_at), how does the order of columns affect query performance? Provide an example of a query that benefits from this index and one that does not."
      })
    ).toBe("written");
  });

  it("filters section using classifyQuestionFormat and attaches format on every item", async () => {
    mockRows.current = [
      {
        id: "db-concept",
        category_id: "cat-db",
        title: "ACID Properties",
        body: "Explain ACID.",
        difficulty: "easy",
        company_tags: [],
        avg_score: null,
        attempt_count: 0,
        created_at: "2026-01-03T00:00:00Z",
        categories: { name: "Database", slug: "database" }
      },
      {
        id: "db-sql",
        category_id: "cat-db",
        title: "Recursive CTE",
        body: "Write a recursive SQL query to find all descendants.",
        difficulty: "hard",
        company_tags: ["Google"],
        avg_score: 75,
        attempt_count: 3,
        created_at: "2026-01-02T00:00:00Z",
        categories: { name: "Database", slug: "database" }
      }
    ];

    const codingRes = await listQuestions({ section: "coding", limit: 20, cursor: 0 });
    expect(codingRes.data?.map((q) => q.id)).toEqual(["db-sql"]);
    expect(codingRes.data?.[0].format).toBe("coding");

    const writtenRes = await listQuestions({ section: "written", limit: 20, cursor: 0 });
    expect(writtenRes.data?.map((q) => q.id)).toEqual(["db-concept"]);
    expect(writtenRes.data?.[0].format).toBe("written");
  });

  it("computes meta.hasCompanies and meta.hasScores across the FULL filtered result set, not just page 1", async () => {
    mockRows.current = [
      {
        id: "q-page1",
        category_id: "cat-dsa",
        title: "Newest Empty Meta",
        body: "No companies or scores on page 1.",
        difficulty: "easy",
        company_tags: [],
        avg_score: null,
        attempt_count: 0,
        created_at: "2026-05-01T00:00:00Z",
        categories: { name: "DSA", slug: "dsa" }
      },
      {
        id: "q-page2",
        category_id: "cat-dsa",
        title: "Older With Meta",
        body: "Has company tag and score on page 2.",
        difficulty: "medium",
        company_tags: ["Stripe"],
        avg_score: 88,
        attempt_count: 5,
        created_at: "2026-01-01T00:00:00Z",
        categories: { name: "DSA", slug: "dsa" }
      }
    ];

    const page1 = await listQuestions({ limit: 1, cursor: 0, sort: "newest" });
    expect(page1.data?.map((q) => q.id)).toEqual(["q-page1"]);
    expect(page1.count).toBe(2);
    expect(page1.meta).toEqual({ hasCompanies: true, hasScores: true });

    // Filtered down to only q-page1 via search -> meta becomes false/false
    const filtered = await listQuestions({ limit: 10, cursor: 0, search: "Newest Empty" });
    expect(filtered.count).toBe(1);
    expect(filtered.meta).toEqual({ hasCompanies: false, hasScores: false });
  });

  it("sorts across the entire filtered result set before pagination", async () => {
    mockRows.current = [
      {
        id: "q-unscored",
        category_id: "cat-dsa",
        title: "Unscored Question",
        body: "No attempts",
        difficulty: "hard",
        company_tags: [],
        avg_score: null,
        attempt_count: 0,
        created_at: "2026-05-01T00:00:00Z",
        categories: { name: "DSA", slug: "dsa" }
      },
      {
        id: "q-zero",
        category_id: "cat-dsa",
        title: "Zero Scored",
        body: "Attempted with 0%",
        difficulty: "medium",
        company_tags: [],
        avg_score: 0,
        attempt_count: 2,
        created_at: "2026-04-01T00:00:00Z",
        categories: { name: "DSA", slug: "dsa" }
      },
      {
        id: "q-high",
        category_id: "cat-dsa",
        title: "High Scored",
        body: "Attempted with 92%",
        difficulty: "easy",
        company_tags: [],
        avg_score: 92,
        attempt_count: 4,
        created_at: "2026-01-01T00:00:00Z",
        categories: { name: "DSA", slug: "dsa" }
      }
    ];

    const byAvg = await listQuestions({ limit: 2, cursor: 0, sort: "avg" });
    expect(byAvg.data?.map((q) => q.id)).toEqual(["q-high", "q-zero"]);

    const byDiff = await listQuestions({ limit: 3, cursor: 0, sort: "difficulty" });
    expect(byAvg.count).toBe(3);
    expect(byDiff.data?.map((q) => q.id)).toEqual(["q-high", "q-zero", "q-unscored"]);
  });
});

it("isolates private resume lists from public, mock and other users' rows", async () => {
  mockRows.current = [
    { id: "public", is_published: true },
    { id: "mine", is_published: false, owner_user_id: "a", is_resume_question: true },
    { id: "other", is_published: false, owner_user_id: "b", is_resume_question: true },
    { id: "mock", is_published: false, owner_user_id: "a", is_resume_question: false }
  ];
  const page = { limit: 20, cursor: 0 };
  expect((await listQuestions(page)).data?.map((q) => q.id)).toEqual(["public"]);
  expect((await listQuestions({ ...page, resumeOwnerId: "a" })).data?.map((q) => q.id)).toEqual(["mine"]);
});

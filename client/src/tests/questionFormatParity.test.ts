import { describe, expect, it } from "vitest";
import { classifyQuestionFormat as classifyClient } from "../lib/questionFormat";
import { classifyQuestionFormat as classifyServer } from "../../../server/src/lib/questionFormat";

const SHARED_CASES = [
  {
    name: "DSA question defaults to coding",
    input: { categories: { slug: "dsa" }, title: "Two Sum", body: "Return indices of two numbers." },
    expected: "coding"
  },
  {
    name: "Frontend question defaults to coding",
    input: { categories: { slug: "frontend" }, title: "Debounce", body: "Implement debounce in JS." },
    expected: "coding"
  },
  {
    name: "System design defaults to written",
    input: { categories: { slug: "system-design" }, title: "Design URL Shortener", body: "Discuss scale." },
    expected: "written"
  },
  {
    name: "Behavioral defaults to written",
    input: {
      categories: { slug: "behavioral" },
      title: "Conflict Resolution",
      body: "Tell me about a time."
    },
    expected: "written"
  },
  {
    name: "HR defaults to written",
    input: { categories: { slug: "hr" }, title: "Strengths and Weaknesses", body: "Share examples." },
    expected: "written"
  },
  {
    name: "Database: Recursive CTEs (explicit SQL query) -> coding",
    input: {
      categories: { slug: "database" },
      title: "SQL: Recursive CTEs for Graph Traversal and Cycle Detection",
      body: "Write a recursive SQL query using a CTE to traverse an organizational hierarchy table."
    },
    expected: "coding"
  },
  {
    name: "Database: Window Functions and CTEs (explicit SQL query) -> coding",
    input: {
      categories: { slug: "database" },
      title: "SQL: Query Optimization with Window Functions and CTEs",
      body: "Write a complex SQL query using Common Table Expressions (CTEs) and window functions."
    },
    expected: "coding"
  },
  {
    name: "Database: Keyset vs. Offset Pagination -> coding",
    input: {
      categories: { slug: "database" },
      title: "Keyset vs. Offset Pagination Under Live Writes",
      body: "Users complain about duplicate or skipped rows when paging through an active feed using SQL OFFSET/LIMIT. Explain why this happens and implement a stable alternative."
    },
    expected: "coding"
  },
  {
    name: "Database: Index Design for Composite Keys -> written",
    input: {
      categories: { slug: "database" },
      title: "SQL: Index Design for Composite Keys and Cardinality",
      body: "When designing a composite index on a table with columns (tenant_id, status, created_at), how does the order of columns affect query performance? Provide an example of a query that benefits from this index and one that does not."
    },
    expected: "written"
  },
  {
    name: "Database: ACID Properties (conceptual) -> written",
    input: {
      categories: { slug: "database" },
      title: "ACID Properties",
      body: "Explain atomicity, consistency, isolation, and durability."
    },
    expected: "written"
  },
  {
    name: "Database: N+1 Problem (conceptual) -> written",
    input: {
      categories: { slug: "database" },
      title: "N+1 Problem",
      body: "What is the N+1 query problem and how do you fix it?"
    },
    expected: "written"
  },
  {
    name: "Database: Zero-Downtime Postgres Schema Migration -> written",
    input: {
      categories: { slug: "database" },
      title: "Zero-Downtime Postgres Schema & Index Migration",
      body: "You need to add a NOT NULL column with a default and a new composite index on a 400M-row Postgres orders table."
    },
    expected: "written"
  },
  {
    name: "Database: Write a SELECT query phrasing -> coding",
    input: {
      categories: { slug: "database" },
      title: "Top Earners",
      body: "Write a SELECT statement returning the top 3 earners per department."
    },
    expected: "coding"
  },
  {
    name: "Uncategorized question with SQL tags defaults to written",
    input: {
      categories: null,
      title: "Database Sharding Trade-offs",
      body: "Discuss hash vs range sharding."
    },
    expected: "written"
  },
  {
    name: "categorySlug fallback matches nested categories.slug",
    input: {
      categorySlug: "DATABASE",
      title: "Pagination",
      body: "Write a query to fetch the next page."
    },
    expected: "coding"
  }
] as const;

describe("Client/server questionFormat parity", () => {
  it.each(SHARED_CASES)("$name", ({ input, expected }) => {
    const clientResult = classifyClient(input);
    const serverResult = classifyServer(input);
    expect(clientResult).toBe(expected);
    expect(serverResult).toBe(expected);
    expect(clientResult).toBe(serverResult);
  });
});

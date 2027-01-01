import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import QuestionDetail from "../components/questions/QuestionDetail";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { classifyQuestionFormat } from "../lib/questionFormat";

const mockList = vi.fn();
const mockMutate = vi.fn(
  (
    _vars: unknown,
    opts?: { onSuccess?: (v: { session: { id: string } }) => void; onSettled?: () => void }
  ) => {
    opts?.onSuccess?.({ session: { id: "started" } });
    opts?.onSettled?.();
  }
);

vi.mock("../services/questions", () => ({
  questionsService: {
    edition: vi.fn(async () => ({
      currentYear: 2026,
      editionTag: "edition-2026",
      count: 14,
      autoUpdatesAnnually: true
    })),
    get: async () => SAMPLE_QUESTIONS[0],
    topics: vi.fn(async () => []),
    list: (...args: unknown[]) => mockList(...args)
  }
}));

vi.mock("../hooks/useSession", () => ({
  useSession: () => ({
    createSession: { isPending: false, mutate: mockMutate },
    answer: { isPending: false, mutate: vi.fn() },
    sessionQuery: { isLoading: false, data: null }
  })
}));

import QuestionBank from "../pages/QuestionBank";

const SAMPLE_QUESTIONS = [
  {
    id: "db-concept",
    title: "ACID Properties",
    body: "Explain atomicity, consistency, isolation, and durability.",
    difficulty: "easy" as const,
    format: "written" as const,
    tags: ["sql", "database"],
    company_tags: [],
    avg_score: null,
    attempt_count: 0,
    hint: null,
    is_premium: false,
    categories: { id: "c-db", name: "Database", slug: "database" }
  },
  {
    id: "db-query",
    title: "SQL: Recursive CTEs for Graph Traversal",
    body: "Write a recursive SQL query using a CTE to detect cycles.",
    difficulty: "hard" as const,
    format: "coding" as const,
    tags: ["sql", "edition-2026"],
    company_tags: ["Google"],
    avg_score: 0,
    attempt_count: 2,
    hint: null,
    is_premium: false,
    categories: { id: "c-db", name: "Database", slug: "database" }
  }
];

const renderPage = (initialEntry = "/questions") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <QuestionBank />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Phase 4: Question Bank", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({
      questions: SAMPLE_QUESTIONS,
      nextCursor: null,
      total: 2,
      meta: { hasCompanies: true, hasScores: true }
    });
  });

  it("matches server classification rule for database questions", () => {
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "ACID Properties",
        body: "Explain ACID."
      })
    ).toBe("written");
    expect(
      classifyQuestionFormat({
        categories: { slug: "database" },
        title: "Recursive CTE",
        body: "Write a recursive SQL query using a CTE."
      })
    ).toBe("coding");
    expect(
      classifyQuestionFormat({
        categories: { slug: "dsa" },
        title: "Two Sum",
        body: "Return indices."
      })
    ).toBe("coding");
  });

  it("keeps badges, row buttons, detail links, and launched session mode aligned per question", async () => {
    const replace = vi.fn();
    const open = vi
      .spyOn(window, "open")
      .mockImplementation(() => ({ document: { body: {} }, location: { replace } }) as unknown as Window);
    renderPage("/questions?category=database&difficulty=easy&page=2&pageSize=10");

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");
    const conceptRow = rows.find((r) => r.textContent?.includes("ACID Properties"))!;
    const queryRow = rows.find((r) => r.textContent?.includes("SQL: Recursive CTEs"))!;

    // Conceptual DB question -> Written badge + Practice button -> mode "practice"
    expect(within(conceptRow).getByText("Written")).toBeInTheDocument();
    expect(within(conceptRow).getByText("Not scored")).toBeInTheDocument();
    fireEvent.click(within(conceptRow).getByRole("button", { name: /^Practice$/i }));
    expect(mockMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ questionId: "db-concept", mode: "practice" }),
      expect.any(Object)
    );

    // SQL query question -> Code IDE badge + 0.0% real score + Solve button -> mode "code"
    expect(within(queryRow).getByText("Code IDE")).toBeInTheDocument();
    expect(within(queryRow).getByText("0.0%")).toBeInTheDocument();
    fireEvent.click(within(queryRow).getByRole("button", { name: /^Solve$/i }));
    expect(mockMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ questionId: "db-query", mode: "code" }),
      expect.any(Object)
    );

    expect(open).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledWith("/session/started");
    open.mockRestore();
    const link = within(conceptRow).getByRole("link", { name: "ACID Properties" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("href", "/questions/db-concept");
    expect(mockList).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: "database", difficulty: "easy", cursor: 10 })
    );
    expect(table).toBeInTheDocument();
  });

  it("starts written practice from a standalone question tab", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/questions/db-concept"]}>
          <Routes>
            <Route path="/questions/:id" element={<QuestionDetail />} />
            <Route path="/session/:id" element={<p>Session opened</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: /Practice written/i }));
    expect(await screen.findByText("Session opened")).toBeInTheDocument();
    expect(mockMutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ questionId: "db-concept", mode: "practice" }),
      expect.any(Object)
    );
  });

  it("hides Companies and Average score columns only when meta reports no data across the full set", async () => {
    mockList.mockResolvedValueOnce({
      questions: [SAMPLE_QUESTIONS[0]],
      nextCursor: null,
      total: 1,
      meta: { hasCompanies: false, hasScores: false }
    });

    renderPage();
    const table = await screen.findByRole("table");
    expect(within(table).queryByRole("columnheader", { name: /Companies/i })).not.toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Average score/i })).not.toBeInTheDocument();

    // When page 1 has empty fields but meta says true (page 2 has data), columns MUST remain visible
    cleanup();
    mockList.mockResolvedValueOnce({
      questions: [SAMPLE_QUESTIONS[0]],
      nextCursor: 1,
      total: 2,
      meta: { hasCompanies: true, hasScores: true }
    });

    renderPage("/questions?page=1");
    const secondTable = await screen.findByRole("table");
    expect(within(secondTable).getByRole("columnheader", { name: /Companies/i })).toBeInTheDocument();
    expect(within(secondTable).getByRole("columnheader", { name: /Average score/i })).toBeInTheDocument();
  });

  it("restores filters, search, sort, and page from URL params and supports combined filtering", async () => {
    renderPage(
      "/questions?section=written&category=database&difficulty=easy&q=ACID&sort=avg&page=2&pageSize=10"
    );

    await waitFor(() => {
      expect(mockList).toHaveBeenCalledWith(
        expect.objectContaining({
          section: "written",
          category: "database",
          difficulty: "easy",
          search: "ACID",
          sort: "avg",
          limit: 10,
          cursor: 10
        })
      );
    });

    expect(screen.getByLabelText("Search problems")).toHaveValue("ACID");
    expect(screen.getByLabelText("Filter by difficulty")).toHaveValue("easy");
    expect(screen.getByLabelText("Sort problems")).toHaveValue("avg");
  });

  it("opens the mobile filter sheet and applies staged filters", async () => {
    renderPage();
    await screen.findByRole("table");

    fireEvent.click(screen.getByRole("button", { name: /Filters/i }));
    const dialog = await screen.findByRole("dialog", { name: /Filter questions/i });
    fireEvent.change(within(dialog).getByLabelText(/Filter by difficulty \(mobile\)/i), {
      target: { value: "hard" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Apply filters/i }));

    await waitFor(() => {
      expect(mockList).toHaveBeenLastCalledWith(expect.objectContaining({ difficulty: "hard", cursor: 0 }));
    });
  });

  it("shows empty state with working Clear filters action, and distinct error state on failure", async () => {
    mockList.mockResolvedValueOnce({
      questions: [],
      nextCursor: null,
      total: 0,
      meta: { hasCompanies: false, hasScores: false }
    });

    renderPage("/questions?q=nonexistent");
    expect(await screen.findByText("No matching questions")).toBeInTheDocument();

    mockList.mockResolvedValueOnce({
      questions: SAMPLE_QUESTIONS,
      nextCursor: null,
      total: 2,
      meta: { hasCompanies: true, hasScores: true }
    });
    const clearButtons = screen.getAllByRole("button", { name: /Clear filters/i });
    fireEvent.click(clearButtons[clearButtons.length - 1]);

    await waitFor(() => {
      expect(screen.getByRole("table")).toBeInTheDocument();
    });

    // Error state must show role="alert" + Retry and NOT empty state
    cleanup();
    mockList.mockRejectedValueOnce(new Error("Database offline"));
    renderPage("/questions?q=trigger-err");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/unable to load questions/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByText("No questions available")).not.toBeInTheDocument();
  });
});

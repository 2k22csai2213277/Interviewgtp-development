import fs from "fs";
import path from "path";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../services/questions", () => ({
  questionsService: {
    edition: vi.fn(async () => ({ currentYear: 2026, tag: "edition-2026", count: 12, targetCount: 12 })),
    topics: vi.fn(async () => [
      { label: "Python", value: "python" },
      { label: "System Design", value: "system-design" }
    ]),
    list: vi.fn(async () => ({
      questions: [
        {
          id: "q-1",
          title: "LRU Cache",
          body: "Implement an O(1) LRU cache.",
          difficulty: "medium",
          tags: ["dsa", "edition-2026"],
          company_tags: ["Google"],
          avg_score: 82,
          attempt_count: 4,
          hint: "Hash map + doubly linked list",
          is_premium: false,
          categories: { name: "DSA", slug: "dsa" }
        }
      ],
      nextCursor: null,
      total: 1
    }))
  }
}));

vi.mock("../services/resumes", () => ({
  resumesService: {
    list: vi.fn(async () => []),
    upload: vi.fn()
  }
}));

vi.mock("../hooks/useSession", () => ({
  useSession: () => ({
    createSession: { isPending: false, mutate: vi.fn() },
    answer: { isPending: false, mutate: vi.fn() },
    sessionQuery: { isLoading: false, data: null }
  })
}));

import QuestionBank from "../pages/QuestionBank";
import MockInterview from "../pages/MockInterview";

describe("Task 3.4 modular decomposition of MockInterview and QuestionBank", () => {
  it("keeps MockInterview, QuestionBank, and all extracted hooks/components under 300 lines", () => {
    const clientSrc = path.resolve(__dirname, "..");
    const filesToCheck = [
      "pages/MockInterview.tsx",
      "pages/QuestionBank.tsx",
      "hooks/useQuestionBank.ts",
      "hooks/useZaraSpeech.ts",
      "hooks/useMockFocusEvents.ts",
      "hooks/useMockInterviewSession.ts",
      "components/mock/MockLobby.tsx",
      "components/mock/MockConnecting.tsx",
      "components/mock/MockStudio.tsx",
      "components/questions/QuestionFiltersBar.tsx",
      "components/questions/QuestionTable.tsx",
      "components/questions/QuestionDetail.tsx"
    ];

    for (const rel of filesToCheck) {
      const fullPath = path.join(clientSrc, rel);
      expect(fs.existsSync(fullPath), `Expected extracted file ${rel} to exist`).toBe(true);
      const lineCount = fs.readFileSync(fullPath, "utf8").split(/\r?\n/).length;
      expect(lineCount, `${rel} has ${lineCount} lines (>= 300)`).toBeLessThan(300);
    }
  });

  it("renders decomposed QuestionBank with filters, rows, and new-tab problem links", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <QuestionBank />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const table = await screen.findByRole("table");
    expect(within(table).getByText("LRU Cache")).toBeInTheDocument();
    expect(screen.getByText("Code Editor Section")).toBeInTheDocument();
    expect(screen.getByText("Written Answer Section")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sync 2026/i })).not.toBeInTheDocument();

    const link = within(table).getByRole("link", { name: /LRU Cache/ });
    expect(link).toHaveAttribute("href", "/questions/q-1");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("renders decomposed MockInterview lobby controls cleanly", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <MockInterview />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText("Configure Interview")).toBeInTheDocument();
    expect(screen.getByText("Strictness Calibration")).toBeInTheDocument();
    expect(screen.getByText("Friendly")).toBeInTheDocument();
    expect(screen.getByText("Standard")).toBeInTheDocument();
    expect(screen.getByText("Ruthless")).toBeInTheDocument();
  });
});

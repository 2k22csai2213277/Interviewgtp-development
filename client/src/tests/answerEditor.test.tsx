import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

vi.mock("../components/session/MonacoCodeEditor", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea
      aria-label="Mock code editor"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}));

import { AnswerEditor } from "../components/session/AnswerEditor";
import { getStarterTemplate, type CodeLanguage } from "../lib/codeTemplates";
import Landing from "../pages/Landing";

const API_URL = "http://localhost:4000";

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("B8 AnswerEditor & marketing gating when sandbox is disabled", () => {
  it("hides the Run Code button and runner console when /api/code/languages reports no available sandbox", async () => {
    server.use(
      http.get(`${API_URL}/api/code/languages`, () =>
        HttpResponse.json({
          languages: [
            { id: "typescript", label: "TypeScript", available: false, note: "Code execution unavailable" },
            { id: "python", label: "Python 3", available: false, note: "Code execution unavailable" }
          ]
        })
      )
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AnswerEditor mode="code" value="" onChange={() => {}} />
      </QueryClientProvider>
    );

    expect(
      await screen.findByText(/AI code review active · write your solution and submit for rubric feedback/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /run code/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Console Output/i)).not.toBeInTheDocument();
  });

  it("hides coding-execution marketing on Landing when code execution sandbox is disabled", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Landing />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByText(/Monaco Editor/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Practice & Voice Modes/i)).toBeInTheDocument();
  });

  it("displays explicit 503 Code execution unavailable message cleanly if run is invoked against disabled backend", async () => {
    server.use(
      http.get(`${API_URL}/api/code/languages`, () =>
        HttpResponse.json({
          languages: [{ id: "typescript", label: "TypeScript", available: true }]
        })
      ),
      http.post(`${API_URL}/api/code/run`, () =>
        HttpResponse.json({ error: "Code execution unavailable" }, { status: 503 })
      )
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AnswerEditor mode="code" value="console.log(1);" onChange={() => {}} />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /run code/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole("button", { name: /run code/i }));
    expect(await screen.findByText(/Code execution unavailable/i)).toBeInTheDocument();
  });

  it("provides unspoiled starter stubs without pre-written answers for Two Sum, Binary Search, and SQL", () => {
    const langs: CodeLanguage[] = ["typescript", "javascript", "python", "sql", "cpp", "c", "java", "go"];
    for (const lang of langs) {
      const twoSumStub = getStarterTemplate(lang, { title: "Two Sum", tags: ["arrays"] });
      expect(twoSumStub).toContain("TODO");
      expect(twoSumStub).not.toMatch(/seen\.has|need\s*=\s*target|JOIN nums b/i);

      const bsStub = getStarterTemplate(lang, { title: "Binary Search", tags: ["arrays"] });
      expect(bsStub).toContain("TODO");
      expect(bsStub).not.toMatch(/while\s*\(?\s*lo\s*<=\s*hi/i);
    }

    const sqlCteStub = getStarterTemplate("sql", {
      title: "SQL: Recursive Org Hierarchy CTE",
      tags: ["sql"]
    });
    expect(sqlCteStub).toContain("TODO");
    expect(sqlCteStub).not.toContain("WITH RECURSIVE org_tree");
  });
});

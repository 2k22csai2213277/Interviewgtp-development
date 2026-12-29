import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const sentryCaptureException = vi.fn();
vi.mock("@sentry/react", () => ({
  init: vi.fn(),
  captureException: (...args: unknown[]) => sentryCaptureException(...args)
}));

vi.mock("../services/questions", () => ({
  questionsService: {
    edition: vi.fn().mockResolvedValue({ currentYear: 2026, tag: "edition-2026", count: 0, targetCount: 12 }),
    topics: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockRejectedValue(new Error("Question service unavailable"))
  }
}));

vi.mock("../hooks/useSession", () => ({
  useSession: () => ({
    createSession: { isPending: false, mutate: vi.fn() },
    answer: { isPending: false, mutate: vi.fn() },
    sessionQuery: {
      isLoading: false,
      isError: true,
      error: new Error("Session fetch failed"),
      refetch: vi.fn(),
      data: null
    }
  })
}));

describe("Phase 3.7: Error/empty/loading states and Sentry ErrorBoundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports React render errors to @sentry/react from AppErrorBoundary and enables source maps in vite.config.ts", async () => {
    const { AppErrorBoundary } = await import("../components/ui/AppErrorBoundary");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const Crash = () => {
      throw new Error("Boom component crash");
    };

    render(
      <AppErrorBoundary>
        <Crash />
      </AppErrorBoundary>
    );

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
    expect(sentryCaptureException).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    const viteConfig = fs.readFileSync(path.resolve(process.cwd(), "vite.config.ts"), "utf8");
    expect(viteConfig).toMatch(/sourcemap/i);
  });

  it("shows explicit error state with retry action when QuestionBank query fails", async () => {
    const QuestionBank = (await import("../pages/QuestionBank")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <QuestionBank />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/unable to load|error|failed/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("shows explicit error state when Session fails to load", async () => {
    const Session = (await import("../pages/Session")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Session />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/unable to load|error|failed/i);
  });
});

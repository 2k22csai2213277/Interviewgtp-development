import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { useAuthStore } from "../store/authStore";

const API_URL = "http://localhost:4000";

const counters = {
  matchCalls: 0,
  createCalls: 0,
  abandonCalls: 0
};

const server = setupServer(
  http.get(`${API_URL}/api/analytics/summary`, () =>
    HttpResponse.json({
      summary: {
        streak: 0,
        totalSessions: 0,
        avgScore: 0,
        evaluatedAnswersCount: 0,
        bestTopic: "No topics yet",
        questionsAnsweredThisWeek: 0
      }
    })
  ),
  http.get(`${API_URL}/api/analytics/skills`, () => HttpResponse.json({ skills: [] })),
  http.get(`${API_URL}/api/analytics/due-reviews`, () =>
    HttpResponse.json({ dueSkills: [], notifications: [] })
  ),
  http.get(`${API_URL}/api/sessions`, () => HttpResponse.json({ sessions: [], nextCursor: null, total: 0 })),
  http.get(`${API_URL}/api/sessions/active-match`, () => {
    counters.matchCalls += 1;
    return HttpResponse.json({ session: null });
  }),
  http.post(`${API_URL}/api/sessions`, async () => {
    counters.createCalls += 1;
    return HttpResponse.json(
      {
        session: { id: "new-sess-1", mode: "practice", status: "active" },
        firstQuestion: null,
        sessionQuestions: []
      },
      { status: 201 }
    );
  }),
  http.patch(`${API_URL}/api/sessions/:id/abandon`, ({ params }) => {
    counters.abandonCalls += 1;
    return HttpResponse.json({
      session: { id: String(params.id), mode: "practice", status: "abandoned" }
    });
  }),
  http.get(`${API_URL}/api/questions/topics`, () =>
    HttpResponse.json({ topics: [{ value: "python", label: "Python" }] })
  ),
  http.get(`${API_URL}/api/resumes`, () => HttpResponse.json({ resumes: [] }))
);

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
beforeEach(() => {
  counters.matchCalls = 0;
  counters.createCalls = 0;
  counters.abandonCalls = 0;
  useAuthStore.setState({
    session: { access_token: "tok-1", user: { id: "u-1" } } as never,
    profile: { id: "u-1", email: "user@example.com", full_name: "Test User", plan: "free" } as never
  });
});
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

const renderWithProviders = (ui: ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

import Dashboard from "../pages/Dashboard";
import CompanyPacks from "../pages/CompanyPacks";

describe("Phase 3: Overview & Company Packs", () => {
  it("renders a clean new-user state with Start practice above metrics and clear denominator copy", async () => {
    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("No graded answers yet")).toBeInTheDocument();
    expect(screen.getByText("Average answer score")).toBeInTheDocument();
    expect(screen.getByText("Completed sessions")).toBeInTheDocument();
    expect(await screen.findByText("No sessions yet")).toBeInTheDocument();
    expect(await screen.findByText("No topic scores yet")).toBeInTheDocument();

    // Start focused practice must appear BEFORE the metrics in document order
    const startHeading = screen.getByRole("heading", { name: "Start focused practice" });
    const completedLabel = screen.getByText("Completed sessions");
    expect(
      startHeading.compareDocumentPosition(completedLabel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("renders one active session with neutral Active badge, Not scored badge, and confirmed Discard", async () => {
    server.use(
      http.get(`${API_URL}/api/analytics/summary`, () =>
        HttpResponse.json({
          summary: {
            streak: 3,
            totalSessions: 0,
            avgScore: 31.7,
            evaluatedAnswersCount: 3,
            bestTopic: "dsa",
            questionsAnsweredThisWeek: 3
          }
        })
      ),
      http.get(`${API_URL}/api/sessions`, () =>
        HttpResponse.json({
          sessions: [
            {
              id: "sess-active-1",
              mode: "practice",
              status: "active",
              overall_score: null,
              started_at: "2026-12-20T00:00:00.000Z",
              metadata: { topicFilter: "python", topicLabel: "Python" }
            }
          ],
          nextCursor: null,
          total: 1
        })
      )
    );

    renderWithProviders(<Dashboard />);

    expect(await screen.findByText("Continue Python")).toBeInTheDocument();
    expect(await screen.findByText("From 3 graded answers")).toBeInTheDocument();
    expect(screen.getByText("31.7%")).toBeInTheDocument();
    expect(screen.getAllByText("Active").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Not scored").length).toBeGreaterThanOrEqual(1);

    // Click Discard -> confirmation modal opens (does NOT call abandon yet!)
    fireEvent.click(screen.getByRole("button", { name: /^Discard$/i }));
    const dialog = await screen.findByRole("dialog", { name: /Discard this session\?/i });
    expect(counters.abandonCalls).toBe(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Discard session" }));
    await waitFor(() => expect(counters.abandonCalls).toBe(1));
  });

  it("shows count for many active sessions, offers Resume vs Start fresh on match, and guards double-clicks", async () => {
    server.use(
      http.get(`${API_URL}/api/sessions`, () =>
        HttpResponse.json({
          sessions: [
            {
              id: "s-1",
              mode: "practice",
              status: "active",
              overall_score: null,
              started_at: "2026-12-20T00:00:00.000Z",
              metadata: { topicFilter: "python", topicLabel: "Python" }
            },
            {
              id: "s-2",
              mode: "practice",
              status: "active",
              overall_score: null,
              started_at: "2026-12-19T00:00:00.000Z",
              metadata: { topicFilter: "java", topicLabel: "Java" }
            },
            {
              id: "s-3",
              mode: "practice",
              status: "active",
              overall_score: 0,
              started_at: "2026-12-18T00:00:00.000Z",
              metadata: { topicFilter: "sql", topicLabel: "SQL" }
            }
          ],
          nextCursor: null,
          total: 3
        })
      ),
      http.get(`${API_URL}/api/sessions/active-match`, async () => {
        counters.matchCalls += 1;
        await new Promise((r) => setTimeout(r, 40));
        return HttpResponse.json({
          session: {
            id: "s-1",
            mode: "practice",
            status: "active",
            started_at: "2026-12-20T00:00:00.000Z",
            metadata: { topicFilter: "python", topicLabel: "Python" }
          }
        });
      })
    );

    renderWithProviders(<Dashboard />);
    expect(await screen.findByText("3 unfinished sessions")).toBeInTheDocument();

    // Real score 0 still shows as 0.0%
    expect(screen.getAllByText("0.0%").length).toBeGreaterThanOrEqual(1);

    // Double-click Start practice: only 1 match request is sent
    const startBtn = screen.getAllByRole("button", { name: /^Start practice$/i })[0];
    fireEvent.click(startBtn);
    fireEvent.click(startBtn);

    const dialog = await screen.findByRole("dialog", { name: /Resume matching session\?/i });
    expect(counters.matchCalls).toBe(1);
    expect(within(dialog).getByRole("button", { name: /Resume session/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Start fresh/i })).toBeInTheDocument();

    // Choosing Start fresh creates a new session
    fireEvent.click(within(dialog).getByRole("button", { name: /Start fresh/i }));
    await waitFor(() => expect(counters.createCalls).toBe(1));
  });

  it("applies active-session reuse and double-click guard to Company Packs", async () => {
    server.use(
      http.get(`${API_URL}/api/sessions/active-match`, async ({ request }) => {
        counters.matchCalls += 1;
        const url = new URL(request.url);
        expect(url.searchParams.get("companyFilter")).toBe("Google");
        await new Promise((r) => setTimeout(r, 30));
        return HttpResponse.json({
          session: {
            id: "pack-sess-1",
            mode: "practice",
            status: "active",
            company_filter: "Google",
            started_at: "2026-12-20T00:00:00.000Z",
            metadata: {}
          }
        });
      })
    );

    renderWithProviders(<CompanyPacks />);
    const googleBtn = screen.getByRole("button", { name: /Practice Google set/i });
    fireEvent.click(googleBtn);
    fireEvent.click(googleBtn);

    expect(await screen.findByRole("dialog", { name: /Resume matching session\?/i })).toBeInTheDocument();
    expect(counters.matchCalls).toBe(1);
  });

  it("shows error state (never empty state) when sessions request fails", async () => {
    server.use(
      http.get(`${API_URL}/api/sessions`, () =>
        HttpResponse.json({ error: "Sessions unavailable" }, { status: 500 })
      )
    );

    renderWithProviders(<Dashboard />);
    expect(
      await screen.findByText(/Unable to load recent sessions/i, {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.queryByText("No sessions yet")).not.toBeInTheDocument();
  });
});

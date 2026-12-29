import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { useAuthStore } from "../store/authStore";

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      refreshSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } }))
    }
  }
}));

vi.mock("../components/analytics/ScoreLineChart", () => ({
  ScoreLineChart: () => <div data-testid="score-line-chart">ScoreChart</div>
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Bar: () => <div />,
  CartesianGrid: () => <div />,
  Tooltip: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />
}));

const API_URL = "http://localhost:4000";

const server = setupServer(
  http.get(`${API_URL}/api/auth/me`, () =>
    HttpResponse.json({
      profile: {
        id: "u-1",
        email: "alex@example.com",
        full_name: "Alex Rivera",
        avatar_url: null,
        plan: "free",
        streak_days: 3,
        onboarding_complete: true,
        mock_report_emails_enabled: true
      }
    })
  ),
  http.get(`${API_URL}/api/analytics/summary`, () =>
    HttpResponse.json({
      summary: {
        streak: 5,
        totalSessions: 8,
        avgScore: 86,
        bestTopic: "system-design",
        questionsAnsweredThisWeek: 12
      }
    })
  ),
  http.get(`${API_URL}/api/analytics/skills`, () =>
    HttpResponse.json({
      skills: [{ id: "sk-1", topic: "system-design", mastery_score: 86, attempts: 4 }]
    })
  ),
  http.get(`${API_URL}/api/analytics/scores`, () =>
    HttpResponse.json({
      scores: [{ id: "s-1", overall_score: 86, completed_at: "2026-12-16T00:00:00.000Z", mode: "practice" }]
    })
  ),
  http.get(`${API_URL}/api/analytics/weak-areas`, () =>
    HttpResponse.json({
      weakAreas: [{ id: "w-1", topic: "dp", mastery_score: 52, attempts: 2 }]
    })
  ),
  http.get(`${API_URL}/api/analytics/activity`, () =>
    HttpResponse.json({ activity: [{ date: "2026-12-16", count: 3 }] })
  ),
  http.get(`${API_URL}/api/analytics/due-reviews`, () =>
    HttpResponse.json({
      dueSkills: [
        { id: "sk-2", topic: "graphs", mastery_score: 62, next_review_at: "2026-12-15T00:00:00.000Z" }
      ],
      notifications: []
    })
  ),
  http.get(`${API_URL}/api/analytics/leaderboard`, () =>
    HttpResponse.json({
      entries: [
        {
          userId: "u-1",
          name: "Alex Rivera",
          avgScore: 90,
          totalPoints: 270,
          sessions: 3,
          isCurrentUser: true
        }
      ]
    })
  ),
  http.get(`${API_URL}/api/sessions`, () =>
    HttpResponse.json({
      sessions: [
        {
          id: "sess-hist-1",
          mode: "practice",
          status: "completed",
          overall_score: 86,
          started_at: "2026-12-15T00:00:00.000Z",
          categories: { name: "System Design" }
        }
      ],
      nextCursor: null,
      total: 1
    })
  ),
  http.get(`${API_URL}/api/questions/topics`, () =>
    HttpResponse.json({ topics: [{ value: "python", label: "Python" }] })
  ),
  http.get(`${API_URL}/api/resumes`, () => HttpResponse.json({ resumes: [] }))
);

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

const renderPage = (ui: ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Phase 5A: Dashboard, Analytics, Leaderboard, Settings, Pricing coverage", () => {
  it("renders Dashboard with summary stats, skill heatmap, due review banner, and recent sessions", async () => {
    useAuthStore.setState({
      session: { access_token: "tok-1" } as never,
      profile: {
        id: "u-1",
        email: "alex@example.com",
        full_name: "Alex Rivera",
        avatar_url: null,
        plan: "free",
        streak_days: 3,
        onboarding_complete: true,
        mock_report_emails_enabled: true
      }
    });
    const Dashboard = (await import("../pages/Dashboard")).default;
    renderPage(<Dashboard />);

    expect(await screen.findByText("86%")).toBeInTheDocument();
    expect(await screen.findByText(/Topics due for review/i)).toBeInTheDocument();
    expect(screen.getByText(/Graphs \(62(?:\.0)?%\)/i)).toBeInTheDocument();
  });

  it("does not crash when /sessions returns an object without a sessions array", async () => {
    server.use(http.get(`${API_URL}/api/sessions`, () => HttpResponse.json({})));
    useAuthStore.setState({
      session: { access_token: "tok-1" } as never,
      profile: {
        id: "u-1",
        email: "alex@example.com",
        full_name: "Alex Rivera",
        avatar_url: null,
        plan: "free",
        streak_days: 3,
        onboarding_complete: true,
        mock_report_emails_enabled: true
      }
    });
    const Dashboard = (await import("../pages/Dashboard")).default;
    renderPage(<Dashboard />);

    expect(await screen.findByText(/No sessions yet/i)).toBeInTheDocument();
  });

  it("renders Analytics, Leaderboard, Pricing, CompanyPacks, and Settings", async () => {
    useAuthStore.setState({
      session: { access_token: "tok-1" } as never,
      profile: {
        id: "u-1",
        email: "alex@example.com",
        full_name: "Alex Rivera",
        avatar_url: null,
        plan: "free",
        streak_days: 3,
        onboarding_complete: true,
        mock_report_emails_enabled: true,
        target_role: "Backend Engineer",
        target_companies: ["Stripe"]
      }
    });

    const Analytics = (await import("../pages/Analytics")).default;
    const Leaderboard = (await import("../pages/Leaderboard")).default;
    const Settings = (await import("../pages/Settings")).default;
    const Pricing = (await import("../pages/Pricing")).default;
    const CompanyPacks = (await import("../pages/CompanyPacks")).default;
    const NotFound = (await import("../pages/NotFound")).default;

    const a = renderPage(<Analytics />);
    expect(await screen.findByText("Analytics")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("score-line-chart")).toBeInTheDocument());
    a.unmount();

    const l = renderPage(<Leaderboard />);
    expect(await screen.findByText(/Alex Rivera \(You\)/i)).toBeInTheDocument();
    l.unmount();

    const s = renderPage(<Settings />);
    expect(screen.getByDisplayValue("Alex Rivera")).toBeInTheDocument();
    s.unmount();

    const p = renderPage(<Pricing />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    p.unmount();

    const cp = renderPage(<CompanyPacks />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    cp.unmount();

    renderPage(<NotFound />);
    expect(screen.getByRole("heading", { name: /page not found/i })).toBeInTheDocument();
  });
});

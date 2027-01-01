import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

const signInWithPasswordMock = vi.fn();
const signUpMock = vi.fn();
const getSessionMock = vi.fn();
const refreshSessionMock = vi.fn();

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPasswordMock(...args),
      signUp: (...args: unknown[]) => signUpMock(...args),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      getSession: (...args: unknown[]) => getSessionMock(...args),
      refreshSession: (...args: unknown[]) => refreshSessionMock(...args),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null })
    },
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis()
    })),
    removeChannel: vi.fn()
  }
}));

vi.mock("../components/session/MonacoCodeEditor", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea
      aria-label="Mock code editor"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}));

vi.mock("../components/feedback/BreakdownChart", () => ({
  BreakdownChart: ({ data }: { data: Record<string, number> }) => (
    <div data-testid="breakdown-chart">{Object.keys(data).join(", ")}</div>
  )
}));

const API_URL = "http://localhost:4000";

const mockSessionPayload = {
  id: "sess-1",
  user_id: "user-1",
  mode: "practice",
  status: "active",
  overall_score: 88,
  started_at: "2026-12-16T00:00:00.000Z",
  completed_at: "2026-12-16T00:15:00.000Z",
  metadata: {
    integrityEvents: [{ type: "tab_hidden", label: "Switched tabs", createdAt: "2026-12-16T00:05:00.000Z" }],
    scorecard: {
      verdict: "Hire",
      modelUsed: "gemini-3.8-flash",
      overallSummary: "Strong systems fundamentals and clear bottleneck mitigation.",
      redFlags: [],
      strengths: ["Quantified p99 latency targets"],
      improvements: ["Elaborate on regional failover RPO"],
      questionComparisons: [
        {
          questionTitle: "Design a Rate Limiter",
          candidateSummary: "Proposed Redis token bucket with sliding fallback.",
          idealAnswerSummary: "Combine local in-memory token leases with Redis LUA atomic refills."
        }
      ]
    }
  },
  session_questions: [
    {
      id: "sq-1",
      session_id: "sess-1",
      question_id: "q-1",
      order_index: 0,
      user_answer: "I would use a distributed Redis token bucket.",
      time_spent_seconds: 120,
      hints_used: 0,
      questions: {
        id: "q-1",
        title: "Design a Rate Limiter",
        body: "Design an API rate limiter capable of handling 1M requests per second.",
        difficulty: "medium",
        tags: ["system-design", "redis"],
        company_tags: ["Stripe"],
        hint: "Consider atomic Lua scripts in Redis.",
        is_premium: false,
        categories: { name: "System Design", slug: "system-design" }
      },
      evaluations: [
        {
          id: "eval-1",
          session_question_id: "sq-1",
          status: "completed",
          score: 88,
          strengths: "Clear token bucket choice and Redis atomicity.",
          gaps: "Mention multi-region replication tradeoffs.",
          suggestions: ["Discuss clock skew and Lua script Atomicity."],
          rubric_breakdown: { Clarity: 22, Architecture: 23, Tradeoffs: 22, Depth: 21 },
          model_answer_hint: "Use Redis EVALSHA for atomic refill & decrement."
        }
      ]
    }
  ]
};

const server = setupServer(
  http.get(`${API_URL}/api/auth/me`, () =>
    HttpResponse.json({
      profile: {
        id: "user-1",
        email: "alex@example.com",
        full_name: "Alex Rivera",
        plan: "free",
        target_role: "Backend Engineer"
      }
    })
  ),
  http.post(`${API_URL}/api/auth/profile`, () =>
    HttpResponse.json({
      profile: { id: "user-1", email: "alex@example.com", full_name: "Alex Rivera", plan: "free" }
    })
  ),
  http.post(`${API_URL}/api/auth/logout`, () => HttpResponse.json({ ok: true })),
  http.get(`${API_URL}/api/code/languages`, () => HttpResponse.json({ provider: "disabled", languages: [] })),
  http.get(`${API_URL}/api/sessions/sess-1`, () => HttpResponse.json({ session: mockSessionPayload })),
  http.post(`${API_URL}/api/sessions/sess-1/answer`, async ({ request }) => {
    const body = (await request.json()) as { userAnswer?: string };
    return HttpResponse.json({
      sessionQuestion: {
        ...mockSessionPayload.session_questions[0],
        user_answer: body.userAnswer ?? "Submitted"
      }
    });
  }),
  http.post(`${API_URL}/api/evaluate`, () =>
    HttpResponse.json({
      evaluation: mockSessionPayload.session_questions[0].evaluations[0]
    })
  ),
  http.patch(`${API_URL}/api/sessions/sess-1/complete`, () =>
    HttpResponse.json({ session: { ...mockSessionPayload, status: "completed" } })
  ),
  http.get(`${API_URL}/api/sessions/sess-1/results`, () =>
    HttpResponse.json({ session: { ...mockSessionPayload, status: "completed" } })
  )
);

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("Phase 3.8: End-to-end frontend flows with MSW", () => {
  beforeEach(() => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: "tok-123" } } });
    refreshSessionMock.mockResolvedValue({ data: { session: { access_token: "tok-123" } } });
  });

  it("handles Login form validation and signs in directly via Supabase + syncs profile via MSW", async () => {
    signInWithPasswordMock.mockResolvedValue({
      data: {
        user: { id: "user-1", email: "alex@example.com" },
        session: { access_token: "tok-login", user: { id: "user-1", email: "alex@example.com" } }
      },
      error: null
    });

    const Login = (await import("../pages/Login")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/dashboard" element={<div>Dashboard Route</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "alex@example.com" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "StrongPassword123!" } });
    fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));

    await waitFor(() => {
      expect(signInWithPasswordMock).toHaveBeenCalledWith({
        email: "alex@example.com",
        password: "StrongPassword123!"
      });
    });
    expect(await screen.findByText("Dashboard Route")).toBeInTheDocument();
  });

  it("handles Signup validation for short and low-complexity passwords before calling Supabase", async () => {
    const Signup = (await import("../pages/Signup")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/signup"]}>
          <Signup />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Alex Rivera" } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "alex@example.com" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "Abc12345!" } });
    fireEvent.click(screen.getByRole("button", { name: /create free account/i }));

    expect(await screen.findByText(/at least 12 characters/i)).toBeInTheDocument();
    expect(signUpMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "lowercaseonly123" } });
    fireEvent.click(screen.getByRole("button", { name: /create free account/i }));
    expect(await screen.findByText(/uppercase, lowercase, number, and symbol/i)).toBeInTheDocument();
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it("completes practice session question answering and evaluation via MSW", async () => {
    const Session = (await import("../pages/Session")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/session/sess-1"]}>
          <Routes>
            <Route path="/session/:id" element={<Session />} />
            <Route path="/sessions/:id/results" element={<div>Results Route</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText("Design a Rate Limiter")).toBeInTheDocument();
    const answerBox = screen.getByPlaceholderText(/structure your written response/i);
    fireEvent.change(answerBox, {
      target: { value: "Distributed Redis token bucket with LUA atomic scripts." }
    });

    fireEvent.click(screen.getByRole("button", { name: /submit for grading/i }));

    expect(await screen.findByText(/Clear token bucket choice and Redis atomicity\./i)).toBeInTheDocument();
    expect(screen.getByText(/Mention multi-region replication tradeoffs\./i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /finish session/i }));
    expect(await screen.findByText("Results Route")).toBeInTheDocument();
  });

  it("renders SessionResults scorecard, expandable feedback, and weakest topics via MSW", async () => {
    const SessionResults = (await import("../pages/SessionResults")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/sessions/sess-1/results"]}>
          <Routes>
            <Route path="/sessions/:id/results" element={<SessionResults />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText("Session complete")).toBeInTheDocument();
    expect(screen.getByText("Hiring Committee Scorecard")).toBeInTheDocument();
    expect(screen.getByText("Hire")).toBeInTheDocument();
    expect(screen.getByText(/Strong systems fundamentals/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Design a Rate Limiter/i })[0]);
    expect(await screen.findByText(/Clear token bucket choice and Redis atomicity\./i)).toBeInTheDocument();
  });

  it("A4: renders failed mock scorecard state with Retry button on SessionResults", async () => {
    let retryCalled = false;
    server.use(
      http.get(`${API_URL}/api/sessions/sess-failed`, () =>
        HttpResponse.json({
          session: {
            ...mockSessionPayload,
            id: "sess-failed",
            mode: "mock",
            status: "completed",
            metadata: { scorecardStatus: "failed", scorecardError: "Scorecard unavailable. Please retry." }
          }
        })
      ),
      http.get(`${API_URL}/api/sessions/sess-failed/results`, () =>
        HttpResponse.json({
          session: {
            ...mockSessionPayload,
            id: "sess-failed",
            mode: "mock",
            status: "completed",
            metadata: { scorecardStatus: "failed", scorecardError: "Scorecard unavailable. Please retry." }
          }
        })
      ),
      http.post(`${API_URL}/api/sessions/sess-failed/scorecard/retry`, () => {
        retryCalled = true;
        return HttpResponse.json({ scorecardStatus: "queued" }, { status: 202 });
      })
    );

    const SessionResults = (await import("../pages/SessionResults")).default;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/sessions/sess-failed/results"]}>
          <Routes>
            <Route path="/sessions/:id/results" element={<SessionResults />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByRole("heading", { name: /Scorecard unavailable/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry scorecard/i }));
    await waitFor(() => {
      expect(retryCalled).toBe(true);
    });
  });
});

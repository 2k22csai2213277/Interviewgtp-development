import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { useAuthStore } from "../store/authStore";

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      refreshSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({ error: null })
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

const API_URL = "http://localhost:4000";

const makeResultsPayload = (
  items: Array<{
    id: string;
    title: string;
    tags: string[];
    score: number | null;
    status?: string;
  }>,
  overallScore: number | null
) => ({
  id: "sess-p8",
  user_id: "u-1",
  mode: "practice",
  status: "completed",
  overall_score: overallScore,
  started_at: "2026-12-20T10:00:00.000Z",
  completed_at: "2026-12-20T10:25:00.000Z",
  metadata: {},
  session_questions: items.map((item, idx) => ({
    id: item.id,
    session_id: "sess-p8",
    question_id: `q-${idx}`,
    order_index: idx,
    user_answer: "Answer",
    questions: {
      id: `q-${idx}`,
      title: item.title,
      body: "Body",
      difficulty: "medium",
      tags: item.tags,
      company_tags: [],
      is_premium: false
    },
    evaluations:
      item.status === "none"
        ? []
        : [
            {
              id: `ev-${idx}`,
              session_question_id: item.id,
              status: item.status ?? "completed",
              score: item.score,
              strengths: "Clear reasoning",
              gaps: "Minor details",
              suggestions: ["Add numbers"],
              rubric_breakdown: {}
            }
          ]
  }))
});

const server = setupServer(
  http.get(`${API_URL}/api/auth/me`, () =>
    HttpResponse.json({
      profile: useAuthStore.getState().profile
    })
  ),
  http.get(`${API_URL}/api/code/languages`, () => HttpResponse.json({ provider: "disabled", languages: [] }))
);

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
beforeEach(() => {
  useAuthStore.setState({
    session: { access_token: "tok-1", user: { id: "u-1", email: "alex@example.com" } } as never,
    profile: {
      id: "u-1",
      email: "alex@example.com",
      full_name: "Alex Rivera",
      avatar_url: null,
      plan: "free",
      streak_days: 3,
      onboarding_complete: true,
      target_role: "Backend Engineer",
      target_companies: ["Stripe"],
      mock_report_emails_enabled: true,
      spaced_repetition_reminders_enabled: false
    }
  });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

const renderWithProviders = (ui: ReactNode, initialEntry = "/") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Phase 8: Privacy voice disclosure, Pricing, Settings, SessionResults, Session", () => {
  it("Privacy page discloses browser speech-to-text for Voice Practice and Mock Room and local draft storage", async () => {
    const Privacy = (await import("../pages/Privacy")).default;
    renderWithProviders(<Privacy />);

    expect(screen.getByText(/Voice Practice, Mock Room, or practice answers/i)).toBeInTheDocument();
    expect(screen.getByText(/Web Speech API/i)).toBeInTheDocument();
    expect(screen.getByText(/does not receive or store raw audio recordings/i)).toBeInTheDocument();
    expect(screen.getByText(/unsaved answer or voice practice transcripts/i)).toBeInTheDocument();
  });

  it("routes the selected one-time Pro pass to Razorpay", async () => {
    const orders: unknown[] = [];
    server.use(
      http.get(`${API_URL}/api/razorpay/options`, () =>
        HttpResponse.json({ stripe: true, razorpay: { annual: true, monthly: true, once: true } })
      ),
      http.post(`${API_URL}/api/razorpay/create-checkout`, async ({ request }) => {
        orders.push(await request.json());
        return HttpResponse.json({ url: "" });
      })
    );
    const Pricing = (await import("../pages/Pricing")).default;
    renderWithProviders(<Pricing />);
    fireEvent.change(screen.getByLabelText(/^Billing/), { target: { value: "once" } });
    const choice = screen.getByLabelText("Pro payment gateway");
    await waitFor(() => expect(choice.querySelector('[value="razorpay"]')).toBeEnabled());
    fireEvent.change(choice, { target: { value: "razorpay" } });
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));
    await waitFor(() => expect(orders).toEqual([expect.objectContaining({ interval: "once" })]));
  });

  it("Pricing makes Upgrade to Pro primary blue for free users and disables Current plan & Included in your plan for pro users without calling checkout", async () => {
    const checkoutIntervals: string[] = [];
    server.use(
      http.post(`${API_URL}/api/stripe/create-checkout`, async ({ request }) => {
        const body = (await request.json()) as { interval?: string };
        checkoutIntervals.push(body.interval ?? "unknown");
        return HttpResponse.json({ url: "" });
      })
    );

    const Pricing = (await import("../pages/Pricing")).default;

    const freeView = renderWithProviders(<Pricing />);
    const upgradeBtn = screen.getByRole("button", { name: "Upgrade to Pro" });
    const annualBtn = screen.getByRole("button", { name: "Choose Annual" });
    expect(upgradeBtn).toBeEnabled();
    expect(upgradeBtn.className).toContain("bg-blue-600");
    expect(annualBtn).toBeEnabled();

    fireEvent.click(upgradeBtn);
    await waitFor(() => expect(checkoutIntervals).toContain("monthly"));
    fireEvent.click(annualBtn);
    await waitFor(() => expect(checkoutIntervals).toContain("annual"));
    expect(checkoutIntervals).toEqual(["monthly", "annual"]);
    freeView.unmount();

    checkoutIntervals.length = 0;
    useAuthStore.setState((state) => ({
      ...state,
      profile: state.profile ? { ...state.profile, plan: "pro" } : null
    }));
    renderWithProviders(<Pricing />);
    const currentBtn = screen.getByRole("button", { name: "Current plan" });
    const includedBtn = screen.getByRole("button", { name: "Included in your plan" });
    expect(currentBtn).toBeDisabled();
    expect(includedBtn).toBeDisabled();
    expect(screen.getByText(/Already on Pro\. Manage billing in Settings\./i)).toBeInTheDocument();

    fireEvent.click(currentBtn);
    fireEvent.click(includedBtn);
    expect(checkoutIntervals).toEqual([]);
  });

  it("Settings shows Saved/Unsaved states, Reset, and accessible switch toggles", async () => {
    server.use(
      http.patch(`${API_URL}/api/auth/me`, async ({ request }) => {
        const body = (await request.json()) as {
          fullName?: string;
          spacedRepetitionRemindersEnabled?: boolean;
        };
        const current = useAuthStore.getState().profile!;
        return HttpResponse.json({
          profile: {
            ...current,
            full_name: body.fullName ?? current.full_name,
            spaced_repetition_reminders_enabled:
              body.spacedRepetitionRemindersEnabled ?? current.spaced_repetition_reminders_enabled
          }
        });
      })
    );

    const Settings = (await import("../pages/Settings")).default;
    renderWithProviders(<Settings />);

    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    const saveBtn = screen.getByRole("button", { name: /Save settings/i });
    expect(saveBtn).toBeDisabled();

    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(3);
    expect(switches[0]).toBeChecked();
    expect(switches[1]).not.toBeChecked();
    expect(switches[2]).not.toBeChecked();

    fireEvent.click(switches[1]);
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    expect(saveBtn).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /Reset/i }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(saveBtn).toBeDisabled();

    fireEvent.click(screen.getAllByRole("switch")[1]);
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Saved");
    });
    expect(saveBtn).toBeDisabled();
  });

  it("Settings hides Manage billing for free users, opens Stripe portal URL for Pro users, and shows error on failure", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue({} as Window);
    let portalRequests = 0;

    server.use(
      http.get(`${API_URL}/api/stripe/portal`, () => {
        portalRequests += 1;
        return HttpResponse.json({ url: "https://billing.stripe.com/p/session/test_123" });
      })
    );

    const Settings = (await import("../pages/Settings")).default;

    // Free user: Manage billing button is hidden
    const freeView = renderWithProviders(<Settings />);
    expect(screen.queryByRole("button", { name: /Manage billing/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Subscription & billing/i)).not.toBeInTheDocument();
    freeView.unmount();

    // Pro user: button visible, calls GET /api/stripe/portal and opens returned URL
    useAuthStore.setState((state) => ({
      ...state,
      profile: state.profile ? { ...state.profile, plan: "pro" } : null
    }));
    const proView = renderWithProviders(<Settings />);
    const manageBtn = screen.getByRole("button", { name: /Manage billing/i });
    fireEvent.click(manageBtn);

    await waitFor(() => expect(portalRequests).toBe(1));
    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(
        "https://billing.stripe.com/p/session/test_123",
        "_blank",
        "noopener,noreferrer"
      )
    );
    proView.unmount();

    // Failed request: shows clear inline error and does not open a new tab
    openSpy.mockClear();
    server.use(
      http.get(`${API_URL}/api/stripe/portal`, () =>
        HttpResponse.json({ error: "No Stripe customer found" }, { status: 400 })
      )
    );
    renderWithProviders(<Settings />);
    fireEvent.click(screen.getByRole("button", { name: /Manage billing/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Unable to open the billing portal right now/i
    );
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });

  it("SessionResults hides weakest areas on high-scoring sessions and only flags genuinely low-scoring tags", async () => {
    server.use(
      http.get(`${API_URL}/api/sessions/sess-p8/results`, () =>
        HttpResponse.json({
          session: makeResultsPayload(
            [
              { id: "sq-1", title: "LRU Cache", tags: ["dsa"], score: 92 },
              { id: "sq-2", title: "URL Shortener", tags: ["system-design"], score: 84 }
            ],
            88
          )
        })
      )
    );

    const SessionResults = (await import("../pages/SessionResults")).default;
    const highView = renderWithProviders(
      <Routes>
        <Route path="/sessions/:id/results" element={<SessionResults />} />
      </Routes>,
      "/sessions/sess-p8/results"
    );

    expect(await screen.findByText("Session complete")).toBeInTheDocument();
    expect(screen.queryByText(/Your weakest areas this session/i)).not.toBeInTheDocument();
    expect(screen.getByText(/all evaluated topics scored 70% or higher/i)).toBeInTheDocument();
    highView.unmount();

    server.use(
      http.get(`${API_URL}/api/sessions/sess-p8/results`, () =>
        HttpResponse.json({
          session: makeResultsPayload(
            [
              { id: "sq-1", title: "LRU Cache", tags: ["dsa"], score: 88 },
              { id: "sq-2", title: "SQL Joins", tags: ["sql"], score: 52 },
              { id: "sq-3", title: "Unscored Prompt", tags: ["behavioral"], score: null, status: "pending" }
            ],
            70
          )
        })
      )
    );

    renderWithProviders(
      <Routes>
        <Route path="/sessions/:id/results" element={<SessionResults />} />
      </Routes>,
      "/sessions/sess-p8/results"
    );

    expect(await screen.findByText(/Your weakest areas this session/i)).toBeInTheDocument();
    expect(screen.getByText(/SQL · 52\.0%/i)).toBeInTheDocument();
    expect(screen.queryByText(/DSA ·/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Behavioral ·/i)).not.toBeInTheDocument();
    expect(screen.getByText("Not scored")).toBeInTheDocument();
  });

  it("Session renders accessible workspace layout buttons with aria-pressed", async () => {
    server.use(
      http.get(`${API_URL}/api/sessions/sess-p8`, () =>
        HttpResponse.json({
          session: {
            ...makeResultsPayload(
              [{ id: "sq-1", title: "Two Sum", tags: ["arrays"], score: null, status: "none" }],
              null
            ),
            status: "active"
          }
        })
      )
    );

    const Session = (await import("../pages/Session")).default;
    renderWithProviders(
      <Routes>
        <Route path="/session/:id" element={<Session />} />
      </Routes>,
      "/session/sess-p8"
    );

    expect(await screen.findByText("Two Sum")).toBeInTheDocument();
    const splitBtn = screen.getByRole("button", { name: "Split view" });
    const codeBtn = screen.getByRole("button", { name: "Code" });
    expect(splitBtn).toHaveAttribute("aria-pressed", "true");
    expect(codeBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(codeBtn);
    expect(codeBtn).toHaveAttribute("aria-pressed", "true");
    expect(splitBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("Session shows a clear error and Retry evaluation button when evaluation fails while keeping the answer", async () => {
    let evalCalls = 0;
    server.use(
      http.get(`${API_URL}/api/sessions/sess-p8`, () =>
        HttpResponse.json({
          session: {
            ...makeResultsPayload(
              [{ id: "sq-1", title: "Two Sum", tags: ["arrays"], score: null, status: "none" }],
              null
            ),
            status: "active"
          }
        })
      ),
      http.post(`${API_URL}/api/sessions/sess-p8/answer`, () =>
        HttpResponse.json({
          sessionQuestion: { id: "sq-1", user_answer: "Use a hash map for O(n) lookup." }
        })
      ),
      http.post(`${API_URL}/api/evaluate`, () => {
        evalCalls += 1;
        if (evalCalls === 1) {
          return HttpResponse.json(
            { error: "AI evaluation service is temporarily unavailable." },
            { status: 503 }
          );
        }
        return HttpResponse.json({
          evaluation: {
            id: "ev-retry",
            session_question_id: "sq-1",
            status: "completed",
            score: 82,
            strengths: "Optimal hash map approach.",
            gaps: "Mention duplicate values.",
            suggestions: ["Handle negative numbers."],
            rubric_breakdown: { correctness: 35, depth: 20, examples: 15, clarity: 12 }
          }
        });
      })
    );

    const Session = (await import("../pages/Session")).default;
    renderWithProviders(
      <Routes>
        <Route path="/session/:id" element={<Session />} />
      </Routes>,
      "/session/sess-p8"
    );

    expect(await screen.findByText("Two Sum")).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/structure your written response/i);
    fireEvent.change(textarea, { target: { value: "Use a hash map for O(n) lookup." } });
    fireEvent.click(screen.getByRole("button", { name: /Submit for grading/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Your answer is saved/i);
    expect(textarea).toHaveValue("Use a hash map for O(n) lookup.");

    fireEvent.click(screen.getByRole("button", { name: /Retry evaluation/i }));
    expect(await screen.findByText(/Optimal hash map approach\./i)).toBeInTheDocument();
    expect(evalCalls).toBe(2);
  });
});

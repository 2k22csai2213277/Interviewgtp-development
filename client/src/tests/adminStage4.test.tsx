import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import AdminAi from "../pages/admin/AdminAi";
import AdminDashboard from "../pages/admin/AdminDashboard";
import AdminFeatures from "../pages/admin/AdminFeatures";
import AdminLeaderboard from "../pages/admin/AdminLeaderboard";
import AdminPayments from "../pages/admin/AdminPayments";
import AdminQuestions from "../pages/admin/AdminQuestions";
import AdminSystemHealth from "../pages/admin/AdminSystemHealth";
import AdminUsers from "../pages/admin/AdminUsers";

const mockAdmin = {
  dashboardOverview: vi.fn(),
  dashboardCharts: vi.fn(),
  listUsers: vi.fn(),
  getUserDetail: vi.fn(),
  updateUserStatus: vi.fn(),
  resetUserQuota: vi.fn(),
  listPayments: vi.fn(),
  paymentsSummary: vi.fn(),
  aiUsage: vi.fn(),
  aiSettings: vi.fn(),
  updateAiSettings: vi.fn(),
  features: vi.fn(),
  updateFeatures: vi.fn(),
  listCategories: vi.fn(),
  listQuestions: vi.fn(),
  createQuestion: vi.fn(),
  transitionQuestion: vi.fn(),
  leaderboard: vi.fn(),
  resetLeaderboardName: vi.fn(),
  systemHealth: vi.fn(),
  listJobs: vi.fn(),
  retryJob: vi.fn()
};

vi.mock("../services/admin", () => ({
  adminService: {
    dashboardOverview: (...args: unknown[]) => mockAdmin.dashboardOverview(...args),
    dashboardCharts: (...args: unknown[]) => mockAdmin.dashboardCharts(...args),
    listUsers: (...args: unknown[]) => mockAdmin.listUsers(...args),
    getUserDetail: (...args: unknown[]) => mockAdmin.getUserDetail(...args),
    updateUserStatus: (...args: unknown[]) => mockAdmin.updateUserStatus(...args),
    resetUserQuota: (...args: unknown[]) => mockAdmin.resetUserQuota(...args),
    listPayments: (...args: unknown[]) => mockAdmin.listPayments(...args),
    paymentsSummary: (...args: unknown[]) => mockAdmin.paymentsSummary(...args),
    aiUsage: (...args: unknown[]) => mockAdmin.aiUsage(...args),
    aiSettings: (...args: unknown[]) => mockAdmin.aiSettings(...args),
    updateAiSettings: (...args: unknown[]) => mockAdmin.updateAiSettings(...args),
    features: (...args: unknown[]) => mockAdmin.features(...args),
    updateFeatures: (...args: unknown[]) => mockAdmin.updateFeatures(...args),
    listCategories: (...args: unknown[]) => mockAdmin.listCategories(...args),
    listQuestions: (...args: unknown[]) => mockAdmin.listQuestions(...args),
    createQuestion: (...args: unknown[]) => mockAdmin.createQuestion(...args),
    transitionQuestion: (...args: unknown[]) => mockAdmin.transitionQuestion(...args),
    leaderboard: (...args: unknown[]) => mockAdmin.leaderboard(...args),
    resetLeaderboardName: (...args: unknown[]) => mockAdmin.resetLeaderboardName(...args),
    systemHealth: (...args: unknown[]) => mockAdmin.systemHealth(...args),
    listJobs: (...args: unknown[]) => mockAdmin.listJobs(...args),
    retryJob: (...args: unknown[]) => mockAdmin.retryJob(...args)
  }
}));

const wrap = (ui: JSX.Element) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Stage 4 Admin Panel Pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === "undefined") {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
  });

  it("renders AdminDashboard with honest pending migration notice when revenue/AI tables are missing", async () => {
    mockAdmin.dashboardOverview.mockResolvedValue({
      range: "30d",
      generatedAt: "2026-12-31T00:00:00Z",
      users: { total: 42, newRegistrations: 5, dau: 4, wau: 10, mau: 25, free: 38, pro: 4, suspended: 0 },
      subscriptions: { activePaid: 4, pastDue: 0, free: 38 },
      revenue: { available: false, reason: "migration_021_pending" },
      ai: { available: false, reason: "migration_021_pending" },
      interviews: { totalMocks: 18, completedMocks: 12, totalEvaluations: 55, failedEvaluations: 1 },
      health: {
        database: "ok",
        redis: "not_configured",
        emailEnabled: false,
        aiEmergencyStop: false,
        maintenanceMode: false,
        failedJobs: 0
      }
    });
    mockAdmin.dashboardCharts.mockResolvedValue({
      range: "30d",
      aiTelemetryAvailable: false,
      series: [{ date: "2026-12-30", signups: 2, sessions: 4, completed: 3, aiRequests: 0, aiTokens: 0 }]
    });

    wrap(<AdminDashboard />);
    expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeInTheDocument();
    expect((await screen.findAllByText(/migration/i)).length).toBeGreaterThan(0);
  });

  it("renders AdminUsers and enforces audit reason inside Suspend modal", async () => {
    mockAdmin.listUsers.mockResolvedValue({
      items: [
        {
          id: "u-1",
          email: "alice@example.com",
          full_name: "Alice Doe",
          plan: "pro",
          account_status: "active",
          created_at: "2026-12-01T00:00:00Z"
        }
      ],
      total: 1,
      limit: 20,
      offset: 0
    });
    mockAdmin.updateUserStatus.mockResolvedValue({ ok: true });

    wrap(<AdminUsers />);
    expect(await screen.findByText("Alice Doe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
    const input = await screen.findByLabelText(/Audit reason/i);
    fireEvent.change(input, { target: { value: "Fraud investigation hold" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(mockAdmin.updateUserStatus).toHaveBeenCalledWith("u-1", "suspend", "Fraud investigation hold");
    });
  });

  it("renders AdminPayments read-only with Stripe Dashboard link", async () => {
    mockAdmin.paymentsSummary.mockResolvedValue({ available: false });
    mockAdmin.listPayments.mockResolvedValue({ available: false, items: [], total: 0 });

    wrap(<AdminPayments />);
    expect(screen.getByRole("link", { name: /Open Razorpay Dashboard/i })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Payments & Revenue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Stripe Dashboard/i })).toHaveAttribute(
      "href",
      "https://dashboard.stripe.com/payments"
    );
  });

  it("renders AdminAi with Emergency AI Stop confirmation", async () => {
    mockAdmin.aiUsage.mockResolvedValue({ available: false });
    mockAdmin.aiSettings.mockResolvedValue({
      aiEmergencyStop: false,
      groqEnabled: true,
      geminiEnabled: true,
      openaiFallbackEnabled: true,
      dailyAiBudgetUsd: 25,
      monthlyAiBudgetUsd: 300,
      source: "defaults",
      providers: {
        groqConfigured: true,
        geminiConfigured: true,
        geminiModel: "gemini-2.5-flash",
        geminiCircuitState: "closed",
        openaiConfigured: true,
        openaiModel: "gpt-4o-mini"
      }
    });

    wrap(<AdminAi />);
    const toggle = await screen.findByRole("checkbox", { name: /Enable Groq primary/i });
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    fireEvent.click(await screen.findByRole("button", { name: "Stop All AI" }));
    expect(await screen.findByText(/Activate Emergency AI Stop/i)).toBeInTheDocument();
  });

  it("renders AdminFeatures, AdminQuestions, AdminLeaderboard, and AdminSystemHealth", async () => {
    mockAdmin.features.mockResolvedValue({
      maintenanceMode: false,
      planLimitsFree: {
        evaluationsPerDay: 5,
        mocksPerMonth: 1,
        maxResumes: 1,
        canAccessPremiumQuestions: false
      },
      planLimitsPro: {
        evaluationsPerDay: 200,
        mocksPerMonth: 50,
        maxResumes: 20,
        canAccessPremiumQuestions: true
      },
      featureFlags: { voicePractice: true, companyPacks: true, resumeDrills: true, leaderboard: true },
      source: "defaults"
    });
    wrap(<AdminFeatures />);
    expect(await screen.findByRole("heading", { name: "Features & Quotas" })).toBeInTheDocument();

    mockAdmin.listCategories.mockResolvedValue({
      items: [{ id: "c-1", name: "System Design", slug: "sd", type: "system_design" }]
    });
    mockAdmin.listQuestions.mockResolvedValue({
      items: [
        {
          id: "q-1",
          category_id: "c-1",
          title: "Design a Cache",
          difficulty: "hard",
          company_tags: ["Google"],
          edition_year: 2026,
          is_premium: true,
          is_published: false,
          attempt_count: 0,
          avg_score: null
        }
      ],
      total: 1
    });
    wrap(<AdminQuestions />);
    expect(await screen.findByText("Design a Cache")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();

    mockAdmin.leaderboard.mockResolvedValue({
      entries: [
        {
          id: "p-1",
          email: "top@example.com",
          leaderboard_opt_in: true,
          leaderboard_display_name: "SummitPro",
          streak_days: 12
        }
      ],
      reportsAvailable: false,
      reports: []
    });
    wrap(<AdminLeaderboard />);
    expect(await screen.findByText("SummitPro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset & opt out" })).toBeInTheDocument();

    mockAdmin.systemHealth.mockResolvedValue({
      checkedAt: "2026-12-31T00:00:00Z",
      latencyMs: 45,
      environment: "staging",
      services: { database: "ok", redis: "not_configured" },
      lastStripeWebhook: null,
      jobs: { pending: 0, processing: 0, completed: 2, failed: 1 },
      externalLinks: { render: "https://dashboard.render.com" }
    });
    mockAdmin.listJobs.mockResolvedValue({
      items: [
        {
          id: "j-1",
          queue: "default",
          job_type: "spaced_repetition",
          status: "failed",
          attempts: 3,
          max_attempts: 3,
          last_error: "SMTP disabled",
          run_after: "2026-12-31T00:00:00Z"
        }
      ]
    });
    wrap(<AdminSystemHealth />);
    expect(await screen.findByText("spaced_repetition")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

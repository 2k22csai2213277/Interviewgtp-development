import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { VOICE_DRAFT_PREFIX, VOICE_LAST_Q_PREFIX, clearAllVoiceDrafts } from "../lib/answerDrafts";

const mockSummary = vi.fn();
const mockSkills = vi.fn();
const mockScores = vi.fn();
const mockWeakAreas = vi.fn();
const mockActivity = vi.fn();
const mockLeaderboard = vi.fn();

vi.mock("../services/analytics", () => ({
  analyticsService: {
    summary: () => mockSummary(),
    skills: () => mockSkills(),
    scores: () => mockScores(),
    weakAreas: () => mockWeakAreas(),
    activity: () => mockActivity(),
    leaderboard: () => mockLeaderboard()
  }
}));

vi.mock("../hooks/useSession", () => ({
  useSession: () => ({
    createSession: { isPending: false, mutate: vi.fn() },
    answer: { isPending: false, mutate: vi.fn() },
    sessionQuery: { isLoading: false, data: null }
  })
}));

vi.mock("../hooks/useStartPractice", () => ({
  useStartPractice: () => ({
    isBusy: false,
    pendingSession: null,
    requestStart: vi.fn(),
    dismissPrompt: vi.fn(),
    resumeMatch: vi.fn(),
    startFreshFromPrompt: vi.fn()
  })
}));

import Analytics from "../pages/Analytics";
import CompanyPacks from "../pages/CompanyPacks";
import Leaderboard from "../pages/Leaderboard";

const wrap = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Voice draft cleanup on Sign out / Delete account", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("clears voice practice drafts and last question without touching unrelated keys", () => {
    window.localStorage.setItem(`${VOICE_DRAFT_PREFIX}u1:q1`, "My spoken answer");
    window.localStorage.setItem(`${VOICE_LAST_Q_PREFIX}u1`, "q1");
    window.localStorage.setItem("interviewgpt-theme", "dark");

    clearAllVoiceDrafts();

    expect(window.localStorage.getItem(`${VOICE_DRAFT_PREFIX}u1:q1`)).toBeNull();
    expect(window.localStorage.getItem(`${VOICE_LAST_Q_PREFIX}u1`)).toBeNull();
    expect(window.localStorage.getItem("interviewgpt-theme")).toBe("dark");
  });
});

describe("Phase 7: Company Packs, Analytics, and Leaderboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSummary.mockResolvedValue({
      totalSessions: 2,
      avgScore: 76.5,
      evaluatedAnswersCount: 8,
      streak: 3,
      bestTopic: "dsa",
      questionsAnsweredThisWeek: 5
    });
    mockSkills.mockResolvedValue([]);
    mockScores.mockResolvedValue([]);
    mockWeakAreas.mockResolvedValue([]);
    mockActivity.mockResolvedValue([]);
    mockLeaderboard.mockResolvedValue([]);
  });

  it("renders compact Company Packs without invented progress numbers", () => {
    wrap(<CompanyPacks />);
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByText("Stripe")).toBeInTheDocument();
    expect(screen.queryByText(/% complete/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("renders Analytics with real metrics, capitalized topics, and actionable empty states", async () => {
    wrap(<Analytics />);
    expect(screen.getByText("Average answer score")).toBeInTheDocument();
    // Wait for all async Analytics queries to settle (can exceed default 1s under parallel test load)
    expect(await screen.findByText("76.5%", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("8 answers")).toBeInTheDocument();
    expect(screen.getByText("DSA")).toBeInTheDocument();

    // Every empty state has a working CTA link/button
    expect(await screen.findByText("No score trend yet", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText("No topic scores yet", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText("No topics due for review", {}, { timeout: 5000 })).toBeInTheDocument();
    const ctas = screen.getAllByRole("link", { name: /Browse questions/i });
    expect(ctas.length).toBeGreaterThanOrEqual(3);
  });

  it("renders Leaderboard without exposing emails and shows CTA when empty", async () => {
    mockLeaderboard.mockResolvedValueOnce([
      {
        userId: "u1",
        name: "Priya Sharma",
        avgScore: 88,
        totalPoints: 176,
        sessions: 2,
        isCurrentUser: false
      },
      {
        userId: "u2",
        name: "leak@example.com",
        avgScore: 70,
        totalPoints: 70,
        sessions: 1,
        isCurrentUser: false
      }
    ]);
    wrap(<Leaderboard />);
    expect(await screen.findByText("Priya Sharma")).toBeInTheDocument();
    expect(screen.queryByText(/leak@example\.com/i)).not.toBeInTheDocument();
    expect(screen.getByText("Anonymous candidate")).toBeInTheDocument();

    // Empty leaderboard -> useful CTA
    mockLeaderboard.mockResolvedValueOnce([]);
    wrap(<Leaderboard />);
    expect(await screen.findByText("No weekly rankings yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start practice/i })).toHaveAttribute("href", "/questions");
  });
});

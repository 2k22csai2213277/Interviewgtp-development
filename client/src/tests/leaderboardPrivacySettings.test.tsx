import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Settings from "../pages/Settings";
import { useAuthStore } from "../store/authStore";

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      refreshSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "tok-1" } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({ error: null })
    }
  }
}));

const API_URL = "http://localhost:4000";
const capturedPatches: Array<Record<string, unknown>> = [];

const server = setupServer(
  http.get(`${API_URL}/api/auth/me`, () =>
    HttpResponse.json({
      profile: useAuthStore.getState().profile
    })
  ),
  http.patch(`${API_URL}/api/auth/me`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    capturedPatches.push(body);
    const current = useAuthStore.getState().profile;
    return HttpResponse.json({
      profile: {
        ...current,
        full_name: body.fullName ?? current?.full_name,
        target_role: body.targetRole ?? current?.target_role,
        ...(body.leaderboardOptIn !== undefined ? { leaderboard_opt_in: body.leaderboardOptIn } : {}),
        ...(body.leaderboardDisplayName !== undefined
          ? { leaderboard_display_name: body.leaderboardDisplayName }
          : {})
      }
    });
  })
);

const renderSettings = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
beforeEach(() => {
  capturedPatches.length = 0;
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
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      mock_report_emails_enabled: true,
      spaced_repetition_reminders_enabled: false,
      leaderboard_opt_in: false,
      leaderboard_display_name: null
    }
  });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

describe("Settings leaderboard privacy controls", () => {
  it("validates opt-in requires a valid display name, rejects reserved/email names, and normalizes on save", async () => {
    renderSettings();

    const optInToggle = screen.getByLabelText(/Show my display name on the weekly leaderboard/i);
    const nameInput = screen.getByLabelText(/Leaderboard display name/i);
    const saveBtn = screen.getByRole("button", { name: /Save settings/i });

    expect(optInToggle).not.toBeChecked();
    expect(screen.getByText("Anonymous candidate")).toBeInTheDocument();

    // Opt in with blank name -> frontend validation blocks submit
    fireEvent.click(optInToggle);
    fireEvent.click(saveBtn);
    expect(await screen.findByText(/Enter a display name to appear on the leaderboard/i)).toBeInTheDocument();
    expect(capturedPatches).toHaveLength(0);

    // Email-like name -> blocked
    fireEvent.change(nameInput, { target: { value: "alex@example.com" } });
    fireEvent.click(saveBtn);
    expect(await screen.findByText(/cannot contain @/i)).toBeInTheDocument();
    expect(capturedPatches).toHaveLength(0);

    // Reserved name -> blocked
    fireEvent.change(nameInput, { target: { value: "InterviewGPT Admin" } });
    fireEvent.click(saveBtn);
    expect(await screen.findByText(/reserved/i)).toBeInTheDocument();
    expect(capturedPatches).toHaveLength(0);

    // Valid name with extra whitespace -> normalized and saved
    fireEvent.change(nameInput, { target: { value: "  Byte   Builder  " } });
    expect(screen.getByText("Byte Builder")).toBeInTheDocument();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(capturedPatches).toHaveLength(1);
    });
    expect(capturedPatches[0]).toMatchObject({
      leaderboardOptIn: true,
      leaderboardDisplayName: "Byte Builder"
    });
  });

  it("supports opting out back to Anonymous candidate and leaves leaderboard fields untouched on unrelated edits", async () => {
    useAuthStore.setState((s) => ({
      ...s,
      profile: s.profile
        ? { ...s.profile, leaderboard_opt_in: true, leaderboard_display_name: "Byte Builder" }
        : null
    }));
    renderSettings();

    // Unrelated edit must NOT send leaderboard fields (safe pre-migration 019)
    fireEvent.change(screen.getByLabelText(/Target role/i), { target: { value: "Staff Engineer" } });
    fireEvent.click(screen.getByRole("button", { name: /Save settings/i }));
    await waitFor(() => expect(capturedPatches).toHaveLength(1));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(capturedPatches[0]).not.toHaveProperty("leaderboardOptIn");
    expect(capturedPatches[0]).not.toHaveProperty("leaderboardDisplayName");

    // Opting out sends false and switches preview to Anonymous candidate
    const optInToggle = screen.getByLabelText(/Show my display name on the weekly leaderboard/i);
    fireEvent.click(optInToggle);
    expect(screen.getByText("Anonymous candidate")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /Save settings/i })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: /Save settings/i }));
    await waitFor(() => expect(capturedPatches).toHaveLength(2));
    expect(capturedPatches[1]).toMatchObject({
      leaderboardOptIn: false
    });
  });
});

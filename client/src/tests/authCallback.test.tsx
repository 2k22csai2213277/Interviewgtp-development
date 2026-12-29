import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockGetSession = vi.fn();
const mockExchangeCodeForSession = vi.fn();
const mockApiGet = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      exchangeCodeForSession: (code: string) => mockExchangeCodeForSession(code)
    }
  }
}));

vi.mock("../services/api", () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args)
  }
}));

vi.mock("react-hot-toast", () => ({
  default: {
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args)
  }
}));

import AuthCallback from "../pages/AuthCallback";

describe("AuthCallback PKCE single-flight code exchange", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/auth/callback?code=test-pkce-code");
    mockApiGet.mockResolvedValue({
      data: { profile: { id: "u-1", email: "user@example.com", plan: "free", full_name: "Test User" } }
    });
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("skips exchangeCodeForSession when a valid session already exists and redirects to /dashboard", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-existing", user: { id: "u-1" } } },
      error: null
    });

    render(
      <MemoryRouter initialEntries={["/auth/callback?code=test-pkce-code"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Dashboard Page")).toBeInTheDocument();
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("calls exchangeCodeForSession strictly once even under React StrictMode double mount", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockExchangeCodeForSession.mockResolvedValue({
      data: { session: { access_token: "tok-new", user: { id: "u-1" } } },
      error: null
    });

    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={["/auth/callback?code=test-pkce-code"]}>
          <Routes>
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      </React.StrictMode>
    );

    expect(await screen.findByText("Dashboard Page")).toBeInTheDocument();
    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith("test-pkce-code");
  });

  it("shows a friendly message instead of raw @supabase/ssr jargon when PKCE verifier is genuinely missing", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockExchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: new Error("PKCE code verifier not found in storage. For SSR frameworks use @supabase/ssr.")
    });

    render(
      <MemoryRouter initialEntries={["/auth/callback?code=test-pkce-code"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          <Route path="/login" element={<div>Login Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Login Page")).toBeInTheDocument();
    });
    expect(mockToastError).toHaveBeenCalledTimes(1);
    const message = String(mockToastError.mock.calls[0]?.[0] ?? "");
    expect(message).not.toMatch(/@supabase\/ssr/i);
    expect(message).toMatch(/different browser|expired|try signing in again/i);
  });
});

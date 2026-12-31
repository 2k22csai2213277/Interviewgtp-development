import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppShellLayout } from "../components/layout/AppShell";
import { Navbar } from "../components/layout/Navbar";
import { Button } from "../components/ui/Button";
import { formatDate, formatTopic } from "../lib/utils";
import { useAuthStore } from "../store/authStore";

const logoutMutate = vi.fn();
let mockIsAuthenticated = false;

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    profile: {
      id: "u-1",
      email: "vaibhav@example.com",
      full_name: "Vaibhav Mishra",
      plan: "free"
    },
    logoutMutation: { isPending: false, mutate: logoutMutate }
  })
}));

describe("Phase 1: Tokens, helpers, and unified AppShell", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    mockIsAuthenticated = false;
    useAuthStore.setState({
      session: { access_token: "tok-1", user: { id: "u-1" } } as never,
      profile: {
        id: "u-1",
        email: "vaibhav@example.com",
        full_name: "Vaibhav Mishra",
        plan: "free"
      } as never
    });
  });

  it("formats dates clearly and capitalizes topics and acronyms properly", () => {
    expect(formatDate("2026-12-20T00:00:00.000Z")).toBe("20 Dec 2026");
    expect(formatDate(null)).toBe("—");
    expect(formatTopic("dsa")).toBe("DSA");
    expect(formatTopic("sql")).toBe("SQL");
    expect(formatTopic("arrays")).toBe("Arrays");
    expect(formatTopic("system-design")).toBe("System Design");
    expect(formatTopic("dp")).toBe("Dynamic Programming");
  });

  it("uses blue primary buttons for actions", () => {
    render(<Button>Start practice</Button>);
    expect(screen.getByRole("button", { name: "Start practice" }).className).toMatch(/bg-blue-600/);
  });

  it("renders a single shell with collapsible sidebar, Mock Room naming, and Pricing + Sign out only inside AccountMenu", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/mock"]}>
          <AppShellLayout>
            <div>Mock lobby content</div>
          </AppShellLayout>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Sidebar uses consistent "Mock Room" name and excludes Pricing & Sign out
    const desktopNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(desktopNav).getByText("Mock Room")).toBeInTheDocument();
    expect(within(desktopNav).queryByText(/AI Mock Room/i)).not.toBeInTheDocument();
    expect(within(desktopNav).queryByText(/Pricing/i)).not.toBeInTheDocument();
    expect(within(desktopNav).queryByText(/Sign out/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Sign out/i })).not.toBeInTheDocument();

    // Collapse & persist sidebar
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(window.localStorage.getItem("interviewgpt:sidebar-collapsed")).toBe("1");
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

    // Open AccountMenu to access Pricing & billing, Settings, and the single Sign out button
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    const menu = screen.getByRole("menu", { name: "Account options" });
    expect(within(menu).getByRole("menuitem", { name: /Pricing & billing/i })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Settings/i })).toBeInTheDocument();
    expect(screen.getAllByText("Sign out")).toHaveLength(1);

    fireEvent.click(within(menu).getByRole("menuitem", { name: /Sign out/i }));
    expect(logoutMutate).toHaveBeenCalledTimes(1);

    // Escape closes mobile drawer opened from bottom nav and restores focus to trigger
    const moreBtn = screen.getByRole("button", { name: "Open more navigation links" });
    moreBtn.focus();
    fireEvent.click(moreBtn);
    const drawer = screen.getByRole("dialog", { name: "Navigation menu" });
    expect(drawer).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Navigation menu" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(moreBtn);
  });

  it("shows Pricing in the public top bar when signed out", () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );
    const publicNav = screen.getByRole("navigation", { name: "Public navigation" });
    expect(within(publicNav).getByText("Pricing")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get started" })).toBeInTheDocument();
  });

  it("shows Go to dashboard and account menu in the public top bar when signed in", () => {
    mockIsAuthenticated = true;
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: /Go to dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open account menu" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Get started" })).not.toBeInTheDocument();
  });
});

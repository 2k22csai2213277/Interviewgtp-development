import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AdminGuard } from "../components/admin/AdminGuard";
import { AdminShellLayout } from "../components/admin/AdminShellLayout";
import AdminAuditLogs from "../pages/admin/AdminAuditLogs";
import AdminSecurity from "../pages/admin/AdminSecurity";
import { useAuthStore } from "../store/authStore";

const mockMe = vi.fn();
const mockListAdmins = vi.fn();
const mockListAuditLogs = vi.fn();

vi.mock("../services/admin", () => ({
  adminService: {
    me: () => mockMe(),
    listAdmins: () => mockListAdmins(),
    grantAdmin: vi.fn(),
    updateAdmin: vi.fn(),
    listAuditLogs: (params: unknown) => mockListAuditLogs(params)
  }
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    profile: { id: "u-1", email: "owner@example.com", full_name: "Owner", plan: "pro" },
    logoutMutation: { isPending: false, mutate: vi.fn() }
  })
}));

const renderWithProviders = (ui: JSX.Element, initialRoute = "/admin") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/login" element={<div>Login Route</div>} />
          <Route path="/admin/*" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("Stage 3 Admin Frontend Security Foundation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      session: { access_token: "tok-admin", user: { id: "u-1" } } as never,
      profile: { id: "u-1", email: "owner@example.com", full_name: "Owner", plan: "pro" } as never
    });
  });

  it("redirects unauthenticated visitors to /login", async () => {
    useAuthStore.setState({ session: null, profile: null });
    renderWithProviders(
      <AdminGuard ready={true}>
        <div>Protected Admin</div>
      </AdminGuard>
    );
    expect(await screen.findByText("Login Route")).toBeInTheDocument();
  });

  it("denies normal non-admin users", async () => {
    mockMe.mockRejectedValueOnce(new Error("Forbidden"));
    renderWithProviders(
      <AdminGuard ready={true}>
        <div>Protected Admin</div>
      </AdminGuard>
    );
    expect(await screen.findByText(/Access denied/i)).toBeInTheDocument();
    expect(screen.queryByText("Protected Admin")).not.toBeInTheDocument();
  });

  it("prompts MFA AAL2 gate when requireMfa is true and mfaVerified is false", async () => {
    mockMe.mockResolvedValueOnce({
      userId: "u-1",
      email: "owner@example.com",
      role: "SUPER_ADMIN",
      permissions: ["security.read", "audit.read"],
      requireMfa: true,
      aal: "aal1",
      mfaVerified: false
    });
    renderWithProviders(
      <AdminGuard ready={true}>
        <div>Protected Admin</div>
      </AdminGuard>
    );
    expect(await screen.findByText(/Admin MFA Required/i)).toBeInTheDocument();
    expect(screen.queryByText("Protected Admin")).not.toBeInTheDocument();
  });

  it("renders AdminShell, AdminSecurity, and AuditLogs diff viewer when AAL2 verified", async () => {
    mockMe.mockResolvedValue({
      userId: "u-1",
      email: "owner@example.com",
      role: "SUPER_ADMIN",
      permissions: ["security.read", "security.write", "audit.read"],
      requireMfa: true,
      aal: "aal2",
      mfaVerified: true
    });
    mockListAdmins.mockResolvedValue({
      items: [
        {
          userId: "u-1",
          email: "owner@example.com",
          fullName: "Owner",
          roleId: "r-1",
          roleName: "SUPER_ADMIN",
          isActive: true,
          requireMfa: true,
          notes: null,
          createdAt: "2026-12-31T00:00:00Z",
          updatedAt: "2026-12-31T00:00:00Z"
        }
      ],
      total: 1,
      roles: [{ id: "r-1", name: "SUPER_ADMIN", description: "Full access" }]
    });
    mockListAuditLogs.mockResolvedValue({
      items: [
        {
          id: "log-1",
          adminUserId: "u-1",
          adminEmail: "owner@example.com",
          action: "admin.grant",
          targetResource: "admin_users",
          targetId: "u-2",
          reason: "Added backup admin",
          previousValues: null,
          newValues: { roleName: "SUPER_ADMIN" },
          requestId: "req-1",
          createdAt: "2026-12-31T00:00:00Z"
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    });

    renderWithProviders(
      <AdminGuard ready={true}>
        <AdminShellLayout>
          <AdminSecurity />
          <AdminAuditLogs />
        </AdminShellLayout>
      </AdminGuard>
    );

    expect(await screen.findByRole("heading", { name: "Admin Accounts" })).toBeInTheDocument();
    expect(await screen.findByText("admin.grant")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grant admin access/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /View diff/i }));
    await waitFor(() => {
      expect(screen.getByText(/Previous values/i)).toBeInTheDocument();
      expect(screen.getByText(/New values/i)).toBeInTheDocument();
    });
  });
});

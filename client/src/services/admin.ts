import { api } from "./api";

export interface AdminMe {
  userId: string;
  email: string;
  role: string;
  permissions: string[];
  requireMfa: boolean;
  aal: string | null;
  mfaVerified: boolean;
}

export interface AdminAccountItem {
  userId: string;
  email: string;
  fullName: string | null;
  roleId: string;
  roleName: string;
  isActive: boolean;
  requireMfa: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminRoleOption {
  id: string;
  name: string;
  description: string;
}

export interface AdminAuditLogItem {
  id: string;
  adminUserId: string | null;
  adminEmail: string | null;
  action: string;
  targetResource: string;
  targetId: string | null;
  reason: string | null;
  previousValues: unknown;
  newValues: unknown;
  requestId: string | null;
  createdAt: string;
}

export interface AdminDashboardOverview {
  range: string;
  generatedAt: string;
  users: {
    total: number;
    newRegistrations: number;
    dau: number;
    wau: number;
    mau: number;
    free: number;
    pro: number;
    suspended: number | null;
  };
  subscriptions: { activePaid: number; pastDue: number; free: number };
  revenue: {
    available: boolean;
    reason?: string;
    currency?: string;
    collectedMinor?: number;
    failedMinor?: number;
    paidCount?: number;
    failedCount?: number;
    mrrEstimateInr?: number;
  };
  ai: {
    available: boolean;
    reason?: string;
    totalRequests?: number;
    groqRequests?: number;
    geminiRequests?: number;
    openaiRequests?: number;
    fallbackRequests?: number;
    failedRequests?: number;
    totalTokens?: number;
    estimatedCostUsd?: number;
  };
  interviews: {
    totalMocks: number;
    completedMocks: number;
    totalEvaluations: number;
    failedEvaluations: number;
  };
  health: {
    database: string;
    redis: string;
    emailEnabled: boolean;
    aiEmergencyStop: boolean;
    maintenanceMode: boolean;
    failedJobs: number;
  };
}

export interface PlanLimits {
  evaluationsPerDay: number;
  mocksPerMonth: number;
  maxResumes: number;
  canAccessPremiumQuestions: boolean;
}

export interface FeatureFlags {
  voicePractice: boolean;
  companyPacks: boolean;
  resumeDrills: boolean;
  leaderboard: boolean;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  full_name: string | null;
  plan: "free" | "pro" | "enterprise";
  account_status?: "active" | "suspended" | "restricted" | null;
  billing_past_due?: boolean;
  streak_days?: number;
  last_active_date?: string | null;
  last_seen_at?: string | null;
  created_at: string;
}

export const adminService = {
  me: async () => {
    const { data } = await api.get<{ admin: AdminMe }>("/api/v1/admin/security/me", { showToast: false });
    return data.admin;
  },
  listAdmins: async () => {
    const { data } = await api.get<{
      items: AdminAccountItem[];
      total: number;
      roles: AdminRoleOption[];
    }>("/api/v1/admin/security/admins");
    return data;
  },
  grantAdmin: async (input: {
    userId: string;
    roleName: string;
    requireMfa: boolean;
    notes?: string;
    reason: string;
  }) => (await api.post("/api/v1/admin/security/admins", input)).data,
  updateAdmin: async (
    userId: string,
    input: {
      roleName?: string;
      isActive?: boolean;
      requireMfa?: boolean;
      notes?: string | null;
      reason: string;
    }
  ) => (await api.patch(`/api/v1/admin/security/admins/${userId}`, input)).data,
  listAuditLogs: async (params: {
    limit?: number;
    offset?: number;
    action?: string;
    targetResource?: string;
    targetId?: string;
  }) =>
    (
      await api.get<{ items: AdminAuditLogItem[]; total: number; limit: number; offset: number }>(
        "/api/v1/admin/audit-logs",
        { params }
      )
    ).data,
  dashboardOverview: async (range: "7d" | "30d" | "90d") =>
    (await api.get<AdminDashboardOverview>("/api/v1/admin/dashboard/overview", { params: { range } })).data,
  dashboardCharts: async (range: "7d" | "30d" | "90d") =>
    (
      await api.get<{
        range: string;
        aiTelemetryAvailable: boolean;
        series: Array<{
          date: string;
          signups: number;
          sessions: number;
          completed: number;
          aiRequests: number;
          aiTokens: number;
        }>;
      }>("/api/v1/admin/dashboard/charts", { params: { range } })
    ).data,
  listUsers: async (params: {
    limit?: number;
    offset?: number;
    q?: string;
    plan?: string;
    status?: string;
  }) =>
    (
      await api.get<{ items: AdminUserListItem[]; total: number; limit: number; offset: number }>(
        "/api/v1/admin/users",
        { params }
      )
    ).data,
  getUserDetail: async (userId: string) =>
    (
      await api.get<{
        profile: AdminUserListItem & {
          account_status_reason?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          leaderboard_opt_in?: boolean;
          leaderboard_display_name?: string | null;
        };
        usageCounters: Array<{ metric: string; period_key: string; count: number; tokens_used?: number }>;
        recentSessions: Array<{
          id: string;
          mode: string;
          status: string;
          overall_score: number | null;
          started_at: string;
        }>;
        resumesMeta: Array<{ id: string; file_name: string; created_at: string }>;
        promotionalAccess: Array<{
          id: string;
          granted_plan: string;
          expires_at: string;
          status: string;
          reason: string;
        }>;
        quotaOverrides: Array<{ id: string; metric: string; limit_value: number; expires_at: string | null }>;
      }>(`/api/v1/admin/users/${userId}`)
    ).data,
  updateUserStatus: async (userId: string, action: "suspend" | "restrict" | "reactivate", reason: string) =>
    (await api.post(`/api/v1/admin/users/${userId}/${action}`, { reason })).data,
  resetUserQuota: async (
    userId: string,
    metric: "evaluations_daily" | "mock_sessions_monthly",
    reason: string
  ) => (await api.post(`/api/v1/admin/users/${userId}/quota-reset`, { metric, reason })).data,
  listSubscriptions: async (params: { limit?: number; offset?: number; plan?: string; pastDue?: string }) =>
    (
      await api.get<{
        items: Array<{
          id: string;
          email: string;
          full_name: string | null;
          plan: string;
          billing_past_due: boolean;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          razorpay_subscription_id?: string | null;
          paid_until?: string | null;
          last_payment_ref?: string | null;
          last_stripe_event_at: number | null;
        }>;
        total: number;
      }>("/api/v1/admin/subscriptions", { params })
    ).data,
  listPromos: async () =>
    (
      await api.get<{
        available: boolean;
        items: Array<{
          id: string;
          user_id: string;
          granted_plan: string;
          starts_at: string;
          expires_at: string;
          status: string;
          reason: string;
        }>;
      }>("/api/v1/admin/subscriptions/promos")
    ).data,
  grantPromo: async (input: {
    userId: string;
    grantedPlan: "pro" | "enterprise";
    expiresAt: string;
    reason: string;
  }) => (await api.post("/api/v1/admin/subscriptions/promos", input)).data,
  revokePromo: async (id: string, reason: string) =>
    (await api.post(`/api/v1/admin/subscriptions/promos/${id}/revoke`, { reason })).data,
  listPayments: async (params: { limit?: number; offset?: number; status?: string }) =>
    (
      await api.get<{
        available: boolean;
        items: Array<{
          id: string;
          stripe_event_id: string;
          stripe_object_id: string;
          stripe_customer_id: string | null;
          event_type: string;
          amount_minor: number;
          currency: string;
          status: string;
          refunded_minor: number;
          dispute_status: string | null;
          occurred_at: string;
        }>;
        total: number;
      }>("/api/v1/admin/payments", { params })
    ).data,
  paymentsSummary: async (range: "7d" | "30d" | "90d") =>
    (
      await api.get<{
        available: boolean;
        currency?: string;
        gateways?: { stripe: boolean; razorpay: boolean; razorpayRecurring: boolean };
        collectedMinor?: number;
        failedMinor?: number;
        refundedMinor?: number;
        disputedCount?: number;
        paidCount?: number;
        failedCount?: number;
        lastWebhookAt?: string | null;
      }>("/api/v1/admin/payments/summary", { params: { range } })
    ).data,
  aiUsage: async (range: "7d" | "30d" | "90d") =>
    (
      await api.get<{
        available: boolean;
        totalRequests?: number;
        groqRequests?: number;
        geminiRequests?: number;
        openaiRequests?: number;
        fallbackRequests?: number;
        failedRequests?: number;
        totalTokens?: number;
        estimatedCostUsd?: number;
        avgLatencyMs?: number;
      }>("/api/v1/admin/ai/usage", { params: { range } })
    ).data,
  aiSettings: async () =>
    (
      await api.get<{
        aiEmergencyStop: boolean;
        groqEnabled: boolean;
        geminiEnabled: boolean;
        openaiFallbackEnabled: boolean;
        dailyAiBudgetUsd: number;
        monthlyAiBudgetUsd: number;
        source: "database" | "defaults";
        providers: {
          groqConfigured: boolean;
          geminiCandidateAccess: boolean;
          geminiConfigured: boolean;
          geminiModel: string;
          geminiCircuitState: string;
          openaiConfigured: boolean;
          openaiModel: string;
        };
      }>("/api/v1/admin/ai/settings")
    ).data,
  updateAiSettings: async (input: {
    aiEmergencyStop?: boolean;
    groqEnabled?: boolean;
    geminiEnabled?: boolean;
    openaiFallbackEnabled?: boolean;
    dailyAiBudgetUsd?: number;
    monthlyAiBudgetUsd?: number;
    reason: string;
  }) => (await api.patch("/api/v1/admin/ai/settings", input)).data,
  features: async () =>
    (
      await api.get<{
        maintenanceMode: boolean;
        planLimitsFree: PlanLimits;
        planLimitsPro: PlanLimits;
        featureFlags: FeatureFlags;
        source: "database" | "defaults";
      }>("/api/v1/admin/features")
    ).data,
  updateFeatures: async (input: {
    maintenanceMode?: boolean;
    planLimitsFree?: PlanLimits;
    planLimitsPro?: PlanLimits;
    featureFlags?: FeatureFlags;
    reason: string;
  }) => (await api.patch("/api/v1/admin/features", input)).data,
  listQuestions: async (params: {
    limit?: number;
    offset?: number;
    q?: string;
    difficulty?: string;
    isPublished?: string;
  }) =>
    (
      await api.get<{
        items: Array<{
          id: string;
          category_id: string | null;
          title: string;
          difficulty: string;
          company_tags: string[] | null;
          edition_year: number | null;
          is_premium: boolean;
          is_published: boolean;
          attempt_count: number | null;
          avg_score: number | null;
        }>;
        total: number;
      }>("/api/v1/admin/questions", { params })
    ).data,
  listCategories: async () =>
    (
      await api.get<{ items: Array<{ id: string; name: string; slug: string; type: string }> }>(
        "/api/v1/admin/questions/categories"
      )
    ).data,
  createQuestion: async (input: {
    categoryId: string;
    title: string;
    body: string;
    expectedAnswer: string;
    difficulty: "easy" | "medium" | "hard";
    companyTags: string[];
    isPremium: boolean;
    editionYear: number;
    reason: string;
  }) => (await api.post("/api/v1/admin/questions", input)).data,
  transitionQuestion: async (
    id: string,
    toStatus: "draft" | "review" | "published" | "archived",
    reason: string
  ) => (await api.post(`/api/v1/admin/questions/${id}/transition`, { toStatus, reason })).data,
  interviewsOverview: async (range: "7d" | "30d" | "90d") =>
    (
      await api.get<{
        totalSessions: number;
        completedSessions: number;
        abandonedSessions: number;
        activeSessions: number;
        totalEvaluations: number;
        failedEvaluations: number;
        avgProcessingMs: number;
        byMode: Array<{ mode: string; count: number }>;
        topCompanies: Array<{ company: string; count: number }>;
      }>("/api/v1/admin/interviews/overview", { params: { range } })
    ).data,
  listInterviews: async (params: { limit?: number; offset?: number; mode?: string; status?: string }) =>
    (
      await api.get<{
        items: Array<{
          id: string;
          user_id: string;
          mode: string;
          status: string;
          company_filter: string | null;
          difficulty_filter: string | null;
          overall_score: number | null;
          started_at: string;
        }>;
        total: number;
      }>("/api/v1/admin/interviews", { params })
    ).data,
  leaderboard: async () =>
    (
      await api.get<{
        entries: Array<{
          id: string;
          email: string;
          leaderboard_opt_in: boolean;
          leaderboard_display_name: string | null;
          streak_days: number;
        }>;
        reportsAvailable: boolean;
        reports: Array<{
          id: string;
          profile_id: string;
          reported_name: string;
          reason: string;
          status: string;
          created_at: string;
        }>;
      }>("/api/v1/admin/leaderboard")
    ).data,
  resetLeaderboardName: async (profileId: string, reason: string) =>
    (await api.post(`/api/v1/admin/leaderboard/${profileId}/reset-name`, { reason })).data,
  systemHealth: async () =>
    (
      await api.get<{
        checkedAt: string;
        latencyMs: number;
        environment: string;
        services: Record<string, unknown>;
        lastStripeWebhook: { event_type: string; status: string; updated_at: string } | null;
        jobs: Record<string, number>;
        externalLinks: Record<string, string>;
      }>("/api/v1/admin/system/health")
    ).data,
  listJobs: async (status?: "pending" | "processing" | "completed" | "failed") =>
    (
      await api.get<{
        items: Array<{
          id: string;
          queue: string;
          job_type: string;
          status: string;
          attempts: number;
          max_attempts: number;
          last_error: string | null;
          run_after: string;
        }>;
      }>("/api/v1/admin/system/jobs", { params: status ? { status } : undefined })
    ).data,
  retryJob: async (id: string, reason: string) =>
    (await api.post(`/api/v1/admin/system/jobs/${id}/retry`, { reason })).data
};

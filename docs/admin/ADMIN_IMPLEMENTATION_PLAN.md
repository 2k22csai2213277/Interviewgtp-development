# InterviewGPT — Admin Panel Implementation Plan

> **Rule:** Development environment ONLY (`2k22csai2213277/Interviewgtp-development`, Supabase staging `ujeqfvuvkaslgymocueo`).
> **Do not modify production, push, merge, or apply database migrations without explicit approval.**

---

## Phase 0 — Baseline Alignment ✅ Completed Locally

- Synced production's **12-character + complexity password policy** back into dev (`client/src/pages/Signup.tsx`, `server/src/routes/auth.ts`, `client/src/tests/appFlows.test.tsx`, `server/tests/authHardening.test.ts`).

## Stage 3 — Security Foundation (Mandatory Gate) ✅ Implemented & Live Verified on Staging (`ujeqfvuvkaslgymocueo`)

1. **Migration `020_admin_security_and_audit.sql`:**
   - `admin_roles`, `admin_permissions`, `admin_role_permissions`, `admin_users`
   - `admin_audit_logs` (with immutability trigger blocking `UPDATE`/`DELETE`)
   - `profiles` additions: `account_status`, `account_status_reason`, `account_status_updated_at`, `last_seen_at` + updated `guard_profile_sensitive_columns()` trigger
   - Seed `SUPER_ADMIN` role + permission keys
2. **Backend middleware & services:**
   - `server/src/middleware/adminAuthMiddleware.ts` (`requireAdmin`, `requireMfaAal2`, `requirePermission`)
   - `server/src/services/admin/auditLogger.ts` (recursive secret/PII sanitizer + append-only insert)
   - Update `authMiddleware.ts` to enforce `account_status === 'suspended' | 'restricted'`
   - Dedicated `adminReadLimiter`, `adminMutationLimiter`, `adminExportLimiter` in `rateLimiter.ts`
   - Mount `/api/v1/admin/security` + `/api/v1/admin/audit-logs`
3. **Frontend shell:**
   - Lazy-loaded `/admin/*` route tree inside `App.tsx`
   - `AdminGuard` + Supabase TOTP MFA verification/enrollment flow
   - `AdminShellLayout` (reusing Summit tokens, `Sidebar`, `AccountMenu`, `Modal`, `DataState`, `Card`, `Badge`, `Skeleton`)
4. **Gate check:** Run full unit + integration + security tests for Stage 3 before proceeding.

## Stage 4 — Core Admin Modules (10 Modules) ✅ Implemented Locally (Migrations `021`–`023` Pending Staging Apply)

| Order | Module                                               | Migration Needed                                    | Backend                                                                | Frontend                                                                | Status   |
| ----- | ---------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------- |
| 1     | **Dashboard** (`/admin/dashboard`)                   | Uses `020`+`021`                                    | `routes/admin/dashboard.ts` (30s cache)                                | `AdminDashboard.tsx` (Recharts + pending banner)                        | ✅ Local |
| 2     | **User Management** (`/admin/users`)                 | Uses `020`                                          | `routes/admin/users.ts`                                                | `AdminUsers.tsx` (search/filter/detail/suspend/quota-reset)             | ✅ Local |
| 3     | **Subscription Management** (`/admin/subscriptions`) | `021` (`promotional_access`)                        | `routes/admin/subscriptions.ts` + `entitlements.ts`                    | `AdminSubscriptions.tsx` (paid vs promos, separate from Stripe)         | ✅ Local |
| 4     | **Payment Overview** (`/admin/payments`)             | `021` (`stripe_transactions_mirror`)                | `stripe.ts` mirror hook + `routes/admin/payments.ts`                   | `AdminPayments.tsx` (read-only ledger + Stripe link)                    | ✅ Local |
| 5     | **AI Management** (`/admin/ai`)                      | `021` (`ai_usage_events`, `platform_settings`)      | `gemini.ts` + `aiTelemetry.ts` + `routes/admin/ai.ts`                  | `AdminAi.tsx` (usage KPIs, routing toggles, **Emergency AI Stop**)      | ✅ Local |
| 6     | **Feature & Quota Mgmt** (`/admin/features`)         | `021` (`platform_settings`, `user_quota_overrides`) | `platformSettings.ts` + `entitlements.ts` + `routes/admin/features.ts` | `AdminFeatures.tsx` (Free/Pro limits, flags, maintenance mode)          | ✅ Local |
| 7     | **Question Bank CMS** (`/admin/questions`)           | `022` (`question_versions`, `workflow_status`)      | `routes/admin/questions.ts`                                            | `AdminQuestions.tsx` (create draft, publish/unpublish/archive)          | ✅ Local |
| 8     | **Interview Management** (`/admin/interviews`)       | None                                                | `routes/admin/interviews.ts`                                           | `AdminInterviews.tsx` (redacted KPIs & session metadata)                | ✅ Local |
| 9     | **Leaderboard Moderation** (`/admin/leaderboard`)    | `023` (`leaderboard_reports`)                       | `routes/admin/leaderboard.ts`                                          | `AdminLeaderboard.tsx` (reset & opt-out only + reports queue)           | ✅ Local |
| 10    | **System Health** (`/admin/system-health`)           | None                                                | `routes/admin/system.ts`                                               | `AdminSystemHealth.tsx` (live probes, external links, failed job retry) | ✅ Local |

## Stage 5 — Additional Modules (5 Modules)

11. **Support** (`/admin/support`) — `023` (`support_tickets`) + triage UI synced with Gmail `/contact`
12. **Notifications & Announcements** (`/admin/notifications`) — `023` (`announcements`) + active banner hook in user app
13. **Analytics & CSV Export** (`/admin/analytics`) — `routes/admin/analytics.ts` (bounded 10k-row CSV export, audited)
14. **Privacy & Data Mgmt** (`/admin/privacy`) — `023` (`privacy_requests`) + deletion failure retry wired to `accountDeletion.ts`
15. **Platform Settings** (`/admin/settings`) — read-only env/integration status overview (zero secrets)

## Stage 6 — QA, Security & Regression Testing

Execute full matrix from `ADMIN_TESTING_PLAN.md` (unit, integration, security/IDOR/RLS, Playwright UI + axe-core, and user-facing regression suite).

## Stage 7 — Final Documentation & Handoff

Create/update: `ADMIN_DEPLOYMENT_GUIDE.md`, `ADMIN_USER_GUIDE.md`, `ADMIN_CHANGELOG.md`, `ADMIN_KNOWN_LIMITATIONS.md`, and update `schemaCheck.ts`.

## Stage 8 — Final Review (Stop for User Approval)

Present complete Stage 8 delivery report. Do **not** deploy, migrate production, or push without explicit approval.

---

## Key Risks & Mitigations

| Risk                                       | Mitigation                                                                                                                         |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Supabase Free Tier 500 MB DB cap           | Aggregate/prune `ai_usage_events` > 90 days via worker; keep raw transcripts out of admin logs                                     |
| Render Free Tier cold starts (15s)         | Cache dashboard queries 60s; avoid N+1 queries; mark stale metrics honestly                                                        |
| Breaking single source of truth for quotas | Refactor `entitlements.ts` in place to read `platform_settings` + `user_quota_overrides` + `promotional_access` with 30s TTL cache |
| Accidentally locking out sole admin        | API blocks deactivating/demoting the last active `SUPER_ADMIN`                                                                     |
| Mixing Stripe paid state with free promos  | Separate `promotional_access` table; webhooks remain sole writer of `stripe_*` fields                                              |
| Losing production security parity          | Complete Phase 0 password-policy sync first; never overwrite prod `server/` or `render.yaml`                                       |

---

## Required Approval Checkpoints

1. **Approval #1 (now):** Approve Stage 1 discovery & 6 architecture docs → start Phase 0 + Stage 3.
2. **Approval #2:** Approve applying migrations `020`–`024` to **staging** Supabase (`ujeqfvuvkaslgymocueo`) only.
3. **Approval #3:** Approve pushing to development (`origin/main`) after QA passes.
4. **Approval #4:** Separate explicit review before any future production migration or deploy.

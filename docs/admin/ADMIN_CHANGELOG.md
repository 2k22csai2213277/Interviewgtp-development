# InterviewGPT — Admin Panel Changelog

## [Stage 4 — All 10 Operational Modules] — 2027-01-01 (Local Only — Uncommitted)

### Summary

Implemented all 10 Stage 4 operational admin modules in the **development repository only** (`2k22csai2213277/Interviewgtp-development`). Migrations `021`–`023` are authored locally and **NOT applied to any database**. Zero production resources, secrets, or `.env*` files were touched.

### Database Migrations (Local-Only SQL — NOT Applied)

- `supabase/migrations/021_admin_platform_ai_billing.sql`: adds `platform_settings`, `user_quota_overrides`, `promotional_access`, `ai_usage_events`, and `stripe_transactions_mirror`; enables RLS and revokes `anon`/`authenticated` grants; seeds 9 default settings and attaches all 17 Stage 4 permission keys to `SUPER_ADMIN`.
- `supabase/migrations/022_admin_questions_cms.sql`: adds `questions.workflow_status`, `updated_at`, `updated_by`, and `question_versions` table with RLS.
- `supabase/migrations/023_admin_moderation_and_support.sql`: adds `leaderboard_reports` table with RLS.

### Backend (`server/src/`)

- Shared services: `services/admin/platformSettings.ts` (30s cache, single source of truth), `services/admin/aiTelemetry.ts` (`estimateAiCostUsd` + best-effort `recordAiUsageEvent`), `services/admin/adminHelpers.ts`.
- Integrations: `services/ai/gemini.ts` (checks `aiEmergencyStop`/`geminiEnabled` outside `NODE_ENV=test`, emits usage telemetry), `services/entitlements.ts` (`resolveEffectiveEntitlements` combining `profiles.plan` + `promotional_access` + `platform_settings` + `user_quota_overrides`), `routes/stripe.ts` (best-effort `recordStripeTransactionMirror` on `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`).
- All 10 routers mounted at `/api/v1/admin/*` in `app.ts`: `dashboard.ts`, `users.ts`, `subscriptions.ts`, `payments.ts` (read-only), `ai.ts`, `features.ts`, `questions.ts`, `interviews.ts` (redacted), `leaderboard.ts` (opt-out/reset only), `system.ts` (fixed lowercase `"open"` circuit state comparison).
- Tests added: `server/tests/adminStage4.test.ts` (5 tests covering 401/AAL2/RBAC, graceful `migration_021_pending`, mutations + audit logs, cost estimator, SQL RLS checks).

### Frontend (`client/src/`)

- Shared UI: `components/admin/AdminUi.tsx` (`AdminPageHeader`, `AdminMetricCard`, `AdminPendingBanner`, `AdminReasonModal`).
- Updated: `services/admin.ts` (all Stage 4 typed methods), `components/admin/AdminShellLayout.tsx` (grouped sidebar + breadcrumbs for all 12 routes), `App.tsx` (10 lazy-loaded Stage 4 routes).
- Created 10 operational pages: `AdminDashboard.tsx`, `AdminUsers.tsx`, `AdminSubscriptions.tsx`, `AdminPayments.tsx`, `AdminAi.tsx`, `AdminFeatures.tsx`, `AdminQuestions.tsx` (with accessible `htmlFor`/`id` form labels), `AdminInterviews.tsx`, `AdminLeaderboard.tsx`, `AdminSystemHealth.tsx`.
- Tests added: `client/src/tests/adminStage4.test.tsx` (5 tests covering pending migration banner, Suspend audit modal, Stripe Dashboard link, Emergency AI Stop modal, Features/Questions/Leaderboard/System Health; includes `ResizeObserver` polyfill for Recharts).

### Stage 4 Verification Summary

- **Server:** `lint=0`, `typecheck=0`, `test=0` (`47/47` files, `156/156` tests), `build=0`.
- **Client:** `lint=0`, `typecheck=0`, `test=0` (`27/27` files, `118/118` tests), `vite build --mode staging=0` (all 10 admin pages split into independent lazy chunks, 5–10 kB each).
- **Stage 4 Bug Fixes During Verification:**
  - `server/src/routes/admin/system.ts`: fixed circuit comparison `"OPEN"` → `"open"`.
  - `server/src/services/ai/gemini.ts`: guarded `getPlatformSettings()` fetch with `config.nodeEnv !== "test"` so unit tests mocking `globalThis.fetch` only observe Gemini calls (`aiEvaluationSafety.test.ts` restored to 2 calls).
  - `client/src/pages/admin/AdminQuestions.tsx`: added `htmlFor`/`id` associations for 4 modal labels (`jsx-a11y/label-has-associated-control`).

---

## [Stage 3 — Security Foundation + Phase 0] — 2027-01-01 (Local Only — Uncommitted)

### Phase 0: Cross-Repo Password Policy Alignment

- Synchronized development signup and password-reset validation with production (`Vaibhav1930/Interview-GPT` @ `080870d6`):
  - Minimum **12 characters** (max 128).
  - Requires uppercase letter, lowercase letter, number, and special character.
- **Files updated:**
  - `client/src/pages/Signup.tsx`
  - `client/src/tests/appFlows.test.tsx`
  - `server/src/routes/auth.ts` (`MIN_PASSWORD_LENGTH`, `PASSWORD_POLICY_MESSAGE`, `hasRequiredPasswordComplexity`, `strongPasswordSchema`, `validatePasswordPolicy`)
  - `server/tests/authHardening.test.ts`

### Stage 3: Security Foundation (No Operational Modules Exposed Yet)

- **Database (local-only SQL, NOT applied to any database):**
  - Added `supabase/migrations/020_admin_security_and_audit.sql`:
    - Added `account_status` (`active` / `suspended` / `restricted`), `account_status_reason`, `account_status_updated_at`, `last_seen_at` to `public.profiles` + indexes.
    - Extended `public.guard_profile_sensitive_columns()` trigger to block non-`service_role` modification of `account_status*`.
    - Added `public.admin_roles`, `public.admin_permissions`, `public.admin_role_permissions`, `public.admin_users`.
    - Added append-only `public.admin_audit_logs` + `prevent_admin_audit_log_mutation()` trigger blocking `UPDATE`/`DELETE`.
    - Enabled RLS and revoked all `anon`/`authenticated` grants across all 5 admin tables.
    - Seeded `SUPER_ADMIN` role and Stage 3 permission keys (`security.read`, `security.write`, `audit.read`).
    - Documented manual one-time SQL bootstrap for the initial `SUPER_ADMIN` (no public endpoint).
- **Backend (`server/src/`):**
  - `types/index.ts` & `types/express.d.ts`: added `account_status*`, `last_seen_at`, `AdminContext`, `req.admin`.
  - `services/admin/auditLogger.ts`: recursive secret/PII sanitizer + append-only `writeAdminAuditLog()`.
  - `middleware/adminAuthMiddleware.ts`: `extractVerifiedJwtAal()`, `requireAdmin` (30s cache + invalidation), `requireMfaAal2`, `requirePermission`.
  - `middleware/authMiddleware.ts`: enforces `account_status === 'suspended'` (`403 ACCOUNT_SUSPENDED`, still allowing `/logout`).
  - `middleware/rateLimiter.ts`: added `adminReadLimiter` (60/min), `adminMutationLimiter` (20/min), `adminExportLimiter` (5/hr).
  - `routes/admin/security.ts`: `/me` (allowed pre-AAL2 so UI can prompt MFA), `GET /admins`, `POST /admins`, `PATCH /admins/:userId` (self-lockout & last-`SUPER_ADMIN` protection + mandatory reason + audit log).
  - `routes/admin/auditLogs.ts`: strictly read-only `GET /` with filters & pagination (`limit <= 100`).
  - `app.ts`: mounted strictly at `/api/v1/admin` before `/api/v1`.
- **Frontend (`client/src/`):**
  - `services/admin.ts`: typed client for `/api/v1/admin/security/*` and `/api/v1/admin/audit-logs`.
  - `components/admin/AdminGuard.tsx`: redirects unauthenticated → `/login`, shows `Access denied` for non-admins, and presents Supabase TOTP MFA enrollment/verification gate for `aal1` admins.
  - `components/admin/AdminShellLayout.tsx`: Summit-styled responsive shell exposing **only** Stage 3 routes (`/admin`, `/admin/security`, `/admin/audit-logs`).
  - `pages/admin/AdminOverview.tsx`, `pages/admin/AdminSecurity.tsx`, `pages/admin/AdminAuditLogs.tsx`.
  - `App.tsx`: lazy-loaded `/admin`, `/admin/security`, `/admin/audit-logs` so normal users never download admin code.
- **Tests added:**
  - `server/tests/adminSecurityFoundation.test.ts` (5 tests)
  - `client/src/tests/adminSecurityFoundation.test.tsx` (4 tests)

### Test Isolation & Config Test Fixes (2027-01-01)

- `server/src/config.ts`: skip automatic `dotenv.config()` during Vitest unit tests (`NODE_ENV === "test" || VITEST === "true"` unless `DOTENV_CONFIG_PATH` is set) so unit tests never connect to live Upstash Redis or read production `.env` values.
- `server/tests/configValidation.test.ts`: updated expected Render service names to match `render.yaml` (`interviewgpt-z7ns` / `interviewgpt-worker-vaibhav1930`) and `render.staging.yaml` (`interviewgtp-development-2` / `interviewgpt-worker-staging`) with an explicit `expect(apiEnv.NODE_ENV).toBe("production")` guard.

### OAuth Redirect Preservation & `dev:staging` Fix (2027-01-01)

- `client/src/lib/authRedirect.ts` _(new)_ + `client/src/tests/authRedirect.test.ts` _(new)_: stores intended relative path in `sessionStorage`, strictly blocks open redirects (`https://`, `//`, `/\`, `javascript:`, `/login`/`/signup`/`/auth/callback` loops including `#` hash fragments), and clears after one use.
- Wired `authRedirect` into `AdminGuard.tsx`, `AuthCallback.tsx`, `useAuth.ts`, and `App.tsx` so Google OAuth and email/password logins return directly to `/admin` (or nested `/admin/*` paths) instead of always redirecting to `/dashboard`.
- `server/package.json`: fixed `"dev:staging"` script argument order from `tsx --env-file=.env.staging watch src/index.ts` → `tsx watch --env-file=.env.staging src/index.ts`.

### Stage 3 Live Verification Summary (Development / Staging `ujeqfvuvkaslgymocueo`)

- **Automated suites:**
  - Server: `lint=0`, `typecheck=0`, `test=0` (`46/46` files, `151/151` tests), `build=0`
  - Client: `lint=0`, `typecheck=0`, `test=0` (`26/26` files, `113/113` tests), `build=0` (staging mode)
- **Live staging Supabase:** `admin_users` has 1 row (`vaibhavmishra71930@gmail.com`, `SUPER_ADMIN`, `is_active: true`, `require_mfa: true`); all 5 admin tables return `42501` for `anon`; `profiles` includes `account_status*` and `last_seen_at`.
- **Live local staging API (`:4000`):** `/health` `200`, `/ready` `200` (`database: ok`, `schema: ok`), `/api/v1/admin/*` unauthenticated `401`, `/api/admin/security/me` `404`.
- **Owner live end-to-end browser verification (CONFIRMED):**
  - Google OAuth redirects back to local staging and preserves `/admin`.
  - Super Admin login works.
  - TOTP MFA **`aal2`** enrolled and verified.
  - `/admin/security` loads and displays the owner's `SUPER_ADMIN` account.
  - `/admin/audit-logs` loads correctly.
- **Secret scan:** `37` changed/untracked files scanned, `0` matches.

### Explicitly NOT Done (Out of Scope / Pending Approval)

- Migration `020` was applied manually by the owner to **staging** (`ujeqfvuvkaslgymocueo`) only — **not** production.
- No commits, pushes, merges, or deployments performed yet.
- No operational Stage 4 modules (`dashboard`, `users`, `subscriptions`, `payments`, `ai`, `features`, `questions`, `interviews`, `leaderboard`, `system`) are exposed.
- No production resources, `.env*` files, Git remotes, pushes, merges, or deployments were touched.

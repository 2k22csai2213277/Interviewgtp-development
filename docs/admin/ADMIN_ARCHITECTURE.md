# InterviewGPT — Admin Panel Architecture & Stage 1 Audit

> **Status:** Stage 3 Security Foundation **live verified on staging (`ujeqfvuvkaslgymocueo`)**; Stage 4 (all 10 operational modules) **implemented locally** (migrations `021`–`023` drafted locally, **NOT applied to any DB**; no push/deploy).
> **Active Repository:** `2k22csai2213277/Interviewgtp-development` (`main` @ `f9d583da`)
> **Production Repository (untouched):** `Vaibhav1930/Interview-GPT` (`main` @ `080870d6`)

---

## 1. Verified Technology Stack (Audit vs. Prompt)

Every technology below was verified directly against `client/package.json`, `server/package.json`, `server/src/`, and `supabase/migrations/`.

| Layer              | Prompt Expectation       | Verified Reality                                                                                                                                                                                                                                       | Evidence                                                                                                      |
| ------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Frontend           | React                    | React `18.3.1`, Vite `5.4.11`, TypeScript `5.7.3`, Tailwind CSS `3.4.17`, React Router `7.18.7`, TanStack Query `5.64.2`, Zustand `4.5.5`, Recharts `2.15.0`, Zod `4.6.7`, react-hook-form `7.54.2`, lucide-react `0.468.0`, react-hot-toast `2.5.1`   | `client/package.json`                                                                                         |
| Backend            | Node.js                  | Node.js `22.x`, Express `5.3.0`, TypeScript `5.7.3`, Zod `4.6.7`, Pino `10.4.0`, Helmet `8.0.0`, express-rate-limit `7.5.0`, Multer `2.5.0`, Compression `1.8.2`                                                                                       | `server/package.json`, `server/src/app.ts`                                                                    |
| Database           | Supabase / PostgreSQL    | Supabase PostgreSQL with `uuid-ossp` + `vector` (`pgvector`), 19 migrations (`001`–`019`), 16 public tables, 1 view (`questions_public`), 11 required RPCs                                                                                             | `supabase/migrations/`, `server/src/services/supabase/schemaCheck.ts`                                         |
| Authentication     | **Clerk / Google OAuth** | **Clerk is NOT used.** Authentication is **Supabase Auth** (`@supabase/supabase-js` `2.49.4`, PKCE flow, Google OAuth, email/password, JWKS / `SUPABASE_JWT_SECRET` verification, Redis token revocation)                                              | `client/src/lib/supabase.ts`, `server/src/middleware/authMiddleware.ts`                                       |
| AI Primary         | Gemini                   | Direct `fetch` to Gemini REST API (`gemini-2.5-flash` default via `GEMINI_MODEL`, circuit breaker + retry)                                                                                                                                             | `server/src/services/ai/gemini.ts`, `server/src/config.ts`                                                    |
| AI Fallback        | OpenAI                   | `openai` `7.74.1` (`gpt-4o-mini` default via `OPENAI_MODEL`, `text-embedding-3-small` for embeddings)                                                                                                                                                  | `server/src/services/ai/embeddings.ts`, `server/src/config.ts`                                                |
| Payments           | Stripe                   | `stripe` `17.7.0` (`apiVersion: "2025-02-24.acacia"`), Checkout + Billing Portal + idempotent webhook (`checkout.session.completed`, `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`) | `server/src/routes/stripe.ts`                                                                                 |
| Email              | Resend                   | `resend` `6.51.2`, gated by `EMAIL_ENABLED=false` kill switch                                                                                                                                                                                          | `server/src/config.ts`, `server/src/services/email/mockReportEmail.ts`, `server/src/jobs/spacedRepetition.ts` |
| Cache / Rate Limit | Upstash Redis            | `ioredis` `5.4.2` with graceful per-instance in-memory fallback (`HybridWindowStore`)                                                                                                                                                                  | `server/src/services/redis/cache.ts`, `server/src/middleware/rateLimiter.ts`                                  |
| Background Jobs    | Node.js worker           | PostgreSQL-backed `jobs` table + `claim_next_job` RPC + `worker_locks` leases (`mock_completion`, `account_deletion`, plus scheduled `spacedRepetition`, `aiLogRetention`, `annualQuestionRefresh`)                                                    | `server/src/jobs/queue.ts`, `server/src/worker.ts`                                                            |
| Hosting            | Render                   | Static frontend + Node API web service + worker (`render.yaml`, `render.staging.yaml`); **note:** live dev API (`interviewgtp-development-2`) behaves as Free Tier (15-min idle spin-down, ~15s cold start)                                            | `render.staging.yaml`, live `/health` probe                                                                   |
| Error Monitoring   | Sentry                   | `@sentry/react` `11.27.0` + `@sentry/node` `11.28.0`                                                                                                                                                                                                   | `client/package.json`, `server/src/app.ts`                                                                    |
| Testing            | Vitest + Playwright      | Client: Vitest `2.1.8`, MSW `2.7.5`, Playwright `1.66.0`, axe-core; Server: Vitest `4.1.6`                                                                                                                                                             | `client/package.json`, `server/package.json`                                                                  |

### Critical Cross-Repo Finding (Stage 1)

- **Password Policy Drift (RESOLVED in Phase 0):** Development (`client/src/pages/Signup.tsx`, `server/src/routes/auth.ts`, and tests) has been synchronized with production (`080870d6`) to enforce **12+ characters with uppercase, lowercase, number, and symbol**.

---

## 2. Complete Module Audit Classification (1–7 Matrix)

Legend:

- **1** Already implemented · **2** Partially implemented · **3** Not implemented
- **4** Requires DB changes · **5** Requires backend changes · **6** Requires frontend changes · **7** Requires external integration

| #   | Admin Module                  | Status                                  | Needs                     | Existing Reusable Code                                                                                                                      | Key Gaps Discovered                                                                                                                                                                         |
| --- | ----------------------------- | --------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Admin Dashboard               | **3** (Not implemented)                 | 4, 5, 6                   | `categories`, `profiles`, `sessions`, `evaluations`, `jobs`, `stripe_events`, `metrics.ts`, Recharts                                        | No admin KPI aggregation endpoints; Prometheus metrics in `metrics.ts` are **in-memory only** and reset on every Render restart/cold start                                                  |
| 2   | User Management               | **2** (Partial primitives)              | 4, 5, 6                   | `profiles`, `authMiddleware.ts` (`invalidateAuthCache`, `revokeAuthToken`), `accountDeletion.ts`, `entitlements.ts`                         | No `account_status` (`active`/`suspended`/`restricted`) column, no `last_login_at` tracking on `profiles`, no admin directory/detail API or UI                                              |
| 3   | Subscription Management       | **2** (Stripe mirror only)              | 4, 5, 6                   | `profiles.plan`, `billing_past_due`, `stripe_customer_id`, `stripe_subscription_id`, `last_stripe_event_at`, `stripe.ts`                    | No renewal/expiry/start dates persisted in Postgres; no separate `promotional_access` table (must NOT mutate Stripe fields to simulate payments)                                            |
| 4   | Payment & Revenue Mgmt        | **2** (Webhook events only)             | 4, 5, 6, 7 (Stripe links) | `stripe_events` table, `stripe.ts` webhook handlers                                                                                         | No `stripe_transactions_mirror` table — `amount`, `currency`, `refund_status`, `dispute_status` are not persisted in Postgres                                                               |
| 5   | AI Management                 | **2** (In-memory metrics)               | 4, 5, 6                   | `gemini.ts` circuit breaker, `embeddings.ts`, `evaluator.ts`, `usage_counters.tokens_used`, `ai_evaluation_logs`, `server/evals/runEval.ts` | No persistent `ai_usage_events` (input/output tokens, estimated cost, feature, latency, fallback flag); no DB-backed provider toggle, budget cap, or **emergency AI kill switch**           |
| 6   | Feature & Quota Mgmt          | **2** (Hardcoded constants)             | 4, 5, 6                   | `entitlements.ts` (`PLAN_ENTITLEMENTS`, `consume_usage_quota`, `refund_usage_quota`), `EMAIL_ENABLED`, `CODE_EXEC_PROVIDER`                 | Limits are hardcoded in `entitlements.ts`; no `platform_settings` / `user_quota_overrides` tables; no runtime maintenance mode or feature toggles                                           |
| 7   | Question Bank CMS             | **2** (Read-only public API)            | 4, 5, 6                   | `questions`, `categories`, `questions_public` view, `questionFormat.ts`, `questionRefresh.ts`, `topicQuestions.ts`                          | No admin CRUD routes, no `workflow_status` (`draft`/`review`/`published`/`archived`), no `question_versions` history table; `routes/questions.ts:143` explicitly notes no admin role exists |
| 8   | Interview Management          | **2** (Raw tables exist)                | 5, 6                      | `sessions`, `session_questions`, `evaluations`, `mock_messages`, `resumes`                                                                  | No admin operational summary API (completion/failure rates, latency, popular roles/categories) with transcript redaction                                                                    |
| 9   | Leaderboard Moderation        | **2** (Opt-in privacy done)             | 4, 5, 6                   | `leaderboard_weekly`, `profiles.leaderboard_opt_in`, `profiles.leaderboard_display_name` (migration `019`), reserved-word regex             | No admin moderation endpoints to view/reset inappropriate names or record moderation reports                                                                                                |
| 10  | Support & Feedback            | **3** (Gmail compose only)              | 4, 5, 6                   | `client/src/pages/Contact.tsx` (`LEGAL_CONFIG.supportEmail` Gmail link)                                                                     | No `support_tickets` table or admin triage UI                                                                                                                                               |
| 11  | System Health                 | **2** (`/health`, `/ready`, `/metrics`) | 5, 6, 7 (Links)           | `app.ts` `/health`, `/ready`, `schemaCheck.ts`, `pingRedis`, `getGeminiCircuitState`, `jobs` table                                          | No unified `/api/v1/admin/system/health` aggregating DB, Redis, Gemini circuit state, OpenAI key presence, Resend `EMAIL_ENABLED`, Stripe webhook recency, and failed jobs                  |
| 12  | Notifications & Announcements | **2** (User `notifications` table)      | 4, 5, 6                   | `notifications` table (`008`) for per-user spaced-repetition reminders                                                                      | No global `announcements` table for platform-wide/maintenance/launch banners                                                                                                                |
| 13  | Analytics & Reports           | **3** (No admin BI)                     | 4, 5, 6                   | `sessions`, `evaluations`, `profiles`, `ai_usage_events` (new), `stripe_transactions_mirror` (new)                                          | No admin growth/retention/conversion/churn endpoints or CSV export endpoints                                                                                                                |
| 14  | Admin Security & RBAC         | **3** (Not implemented)                 | 4, 5, 6, 7 (Supabase MFA) | `authMiddleware.ts`, `guard_profile_sensitive_columns()` trigger, `rateLimiter.ts`, `helmet`                                                | Zero `admin_users` / `admin_roles` / `admin_permissions`, zero `requireAdmin` middleware, zero MFA (AAL2) enforcement                                                                       |
| 15  | Audit Logs                    | **3** (Not implemented)                 | 4, 5, 6                   | `requestIdMiddleware` (`lib/logger.ts`), Pino structured logs                                                                               | No append-only `admin_audit_logs` DB table with sanitized before/after JSON                                                                                                                 |
| 16  | Privacy & Data Mgmt           | **2** (Self-serve deletion exists)      | 4, 5, 6                   | `profiles.deletion_requested_at`, `accountDeletion.ts`, `jobs` (`account_deletion`)                                                         | No `privacy_requests` workflow table for tracking export requests, status transitions, or deletion failure retry UI                                                                         |
| 17  | Platform Settings             | **2** (`config.ts` env vars)            | 5, 6                      | `server/src/config.ts`, `isConfigured()`                                                                                                    | No read-only admin status endpoint (must never return secret values)                                                                                                                        |
| 18  | Future Growth                 | **3** (Deferred)                        | 4, 5, 6                   | —                                                                                                                                           | Out of scope for MVP/v1 (referrals, affiliates, campaigns, beta cohorts)                                                                                                                    |

---

## 3. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Browser["Client (React 18 + Vite + Summit UI)"]
        UserUI["User App (/dashboard, /mock, /history, /skills)"]
        AdminUI["Admin Area (/admin/*, lazy-loaded)"]
    end

    subgraph Edge["Render Edge + Express 5 API"]
        AuthMW["authMiddleware (Supabase JWT + Redis Revocation)"]
        AdminMW["requireAdmin + requirePermission + MFA (AAL2)"]
        RateLim["HybridWindowStore (Upstash Redis / Memory)"]
        AdminAPI["/api/v1/admin/* Routers"]
        PublicAPI["/api/v1/* Routers"]
        AuditSvc["auditLogger (append-only)"]
    end

    subgraph Data["Supabase PostgreSQL + Storage"]
        CoreDB["Existing Tables (profiles, questions, sessions, stripe_events, jobs, usage_counters)"]
        AdminDB["New Admin Tables (admin_users, admin_audit_logs, ai_usage_events, platform_settings, etc.)"]
        SupaAuth["Supabase Auth + MFA"]
        Storage["Private resumes Bucket"]
    end

    subgraph External["External Services"]
        Gemini["Gemini API (Primary)"]
        OpenAI["OpenAI API (Fallback)"]
        Stripe["Stripe Checkout & Webhooks"]
        Resend["Resend (EMAIL_ENABLED gated)"]
        Sentry["Sentry Monitoring"]
    end

    UserUI --> PublicAPI
    AdminUI --> AdminAPI
    PublicAPI --> RateLim --> AuthMW --> CoreDB
    AdminAPI --> RateLim --> AuthMW --> AdminMW --> AdminDB
    AdminMW --> CoreDB
    AdminAPI --> AuditSvc --> AdminDB
    AuthMW --> SupaAuth
    PublicAPI --> Gemini
    PublicAPI --> OpenAI
    Stripe -->|"POST /api/v1/stripe/webhook"| PublicAPI
    PublicAPI --> Resend
    PublicAPI --> Storage
    Edge --> Sentry
```

---

## 4. Admin Authentication & Authorization Flow

```mermaid
sequenceDiagram
    actor Admin
    participant UI as Admin UI (/admin/*)
    participant Supa as Supabase Auth (MFA)
    participant API as Express /api/v1/admin/*
    participant DB as PostgreSQL (RLS)
    participant Audit as admin_audit_logs

    Admin->>UI: Open /admin
    UI->>Supa: getSession() (JWT + aal claim)
    alt No session
        UI-->>Admin: Redirect to /login
    else Session exists
        UI->>API: GET /api/v1/admin/security/me (Bearer JWT)
        API->>API: authMiddleware (verify JWT + check revocation)
        API->>DB: SELECT admin_users + role + permissions WHERE user_id = req.user.id AND is_active = true
        alt Not an active admin
            API-->>UI: 403 Forbidden (generic message)
            UI-->>Admin: Show Access Denied / Redirect
        else Active admin, MFA not verified (aal1)
            API-->>UI: 403 { code: "MFA_REQUIRED" }
            UI-->>Admin: Prompt Supabase TOTP MFA verification (AAL2)
        else Active admin + AAL2 verified
            API-->>UI: 200 { adminProfile, roles, permissions, mfaVerified }
            UI-->>Admin: Render Admin Shell with permitted nav items
        end
    end

    Admin->>UI: Perform sensitive mutation (e.g., suspend user)
    UI-->>Admin: Confirmation modal (requires reason)
    Admin->>UI: Confirm with reason
    UI->>API: POST /api/v1/admin/users/:id/suspend (Bearer JWT + reason)
    API->>API: requirePermission("users.suspend") + requireAal2
    API->>DB: Transaction/atomic update + invalidateAuthCache
    API->>Audit: INSERT append-only log (before/after JSON, reason, request_id)
    API-->>UI: 200 Updated sanitized record
```

---

## 5. Key Integration Flows

### 5.1 AI Usage Monitoring & Emergency Kill Switch

```mermaid
flowchart TD
    Req["User triggers Evaluate / Mock / Scorecard / Resume"] --> Gate{"platform_settings.ai_emergency_stop?"}
    Gate -->|true| Block["503 Service Unavailable (AI temporarily paused)"]
    Gate -->|false| Budget{"Daily / Monthly Budget Exceeded?"}
    Budget -->|true| Block
    Budget -->|false| Primary{"Gemini enabled & circuit closed?"}
    Primary -->|yes| CallGem["Call Gemini API (timeout + retry)"]
    CallGem -->|ok| Log["Insert ai_usage_events + update usage_counters"]
    CallGem -->|error| Fallback{"OpenAI enabled & configured?"}
    Primary -->|no| Fallback
    Fallback -->|yes| CallOai["Call OpenAI API (fallback=true)"]
    CallOai -->|ok| Log
    CallOai -->|error| Fail["Refund quota + log error event + 502/503"]
    Fallback -->|no| Fail
```

### 5.2 Subscription & Promotional Access Separation

```mermaid
flowchart LR
    StripeWH["Stripe Webhook (source of truth for paid billing)"] --> StripeEv["stripe_events (idempotency)"]
    StripeEv --> Mirror["stripe_transactions_mirror (read-only ledger)"]
    StripeEv --> ProfilePaid["profiles.plan / billing_past_due / stripe_*"]

    AdminAction["Admin grants promo Pro"] --> PromoTbl["promotional_access (separate table with expires_at + reason)"]
    PromoTbl --> AuditLog["admin_audit_logs"]

    Entitlements["entitlements.ts resolveEffectivePlan(profile, promo)"] --> ProfilePaid
    Entitlements --> PromoTbl
```

### 5.3 Append-Only Audit Logging

```mermaid
flowchart LR
    Mut["Admin Mutation Route"] --> Validate["Zod Validation + State Check"]
    Validate --> Before["Snapshot previous sanitized state"]
    Before --> Apply["Apply DB Update / Action"]
    Apply --> After["Snapshot new sanitized state"]
    After --> Sanitize["Strip secrets, tokens, raw resumes, transcripts"]
    Sanitize --> Insert["INSERT INTO admin_audit_logs (no UPDATE/DELETE grants)"]
```

### 5.4 Privacy & Deletion Request Workflow

```mermaid
stateDiagram-v2
    [*] --> pending: Request created (self-serve or admin)
    pending --> in_progress: Worker claims account_deletion job
    in_progress --> completed: Storage PDFs + auth.users + cascaded rows removed
    in_progress --> failed: Error logged (last_error saved)
    failed --> pending: Admin retries job with reason (audited)
    completed --> [*]
```

---

## 6. Reusable Frontend Primitives & Conventions

The admin area (`/admin/*`) will reuse the existing **Summit** design system without adding new UI component libraries:

- Layout pattern: dedicated `AdminShellLayout` mirroring `AppShellLayout` (`Sidebar`, collapsible state persisted in `localStorage`, mobile drawer, `ThemeToggle`, `AccountMenu`, `inert` focus-trap support)
- Primitives: `Card`, `CardContent`, `Button`, `Badge`, `StatusBadge`, `Input`, `Modal`, `DataState`, `Skeleton`, `EmptyState`, `QueryErrorBanner`
- Data & forms: `@tanstack/react-query`, `axios` (`api` instance with auth interceptor), `react-hook-form` + `zod`, `recharts` (lazy-loaded via `LazyCharts` pattern)
- Lazy loading: entire `/admin/*` bundle code-split via `React.lazy()` so normal users never download admin code.

---

## 7. Explicit Architectural Non-Goals (Delegate to Existing Tools)

| Concern                                               | Delegated Tool     | Reason                                                           |
| ----------------------------------------------------- | ------------------ | ---------------------------------------------------------------- |
| Coupons, invoices, issuing refunds, fighting disputes | Stripe Dashboard   | Avoids PCI/billing divergence and duplicated state               |
| Stack traces, error grouping, alert rules             | Sentry Dashboard   | Purpose-built monitoring already integrated                      |
| Deploy history, rollbacks, live container stdout      | Render Dashboard   | Zero-budget friendly; avoids privileged Render API tokens in app |
| Raw SQL, connection pooling, Auth SMTP config         | Supabase Dashboard | Prevents dangerous raw-DB exposure inside web admin              |
| Secrets & environment variables                       | Render Env Vars    | Admin UI shows read-only configured/unconfigured booleans only   |

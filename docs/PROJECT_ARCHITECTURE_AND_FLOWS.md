# InterviewGPT — Project Architecture & User Flows

**Last Audited:** 2026-12-30  
**Audited Codebases:**

- **Production snapshot (`Vaibhav1930/Interview-GPT`):** commit `d7d95a043a8fb722d397b99b71a02f08e9f8331d` (checked out in `C:\Users\vaibh\.gemini\antigravity\scratch\Interview-GPT-prod-remediation-wt`)
- **Development repository (`2k22csai2213277/Interviewgtp-development`):** commit `c833faf4d1117f9b13148aa59d870ab7f30d51c3` plus local uncommitted hardening work in `C:\Users\vaibh\.gemini\antigravity\scratch\Interview-GPT`

---

## 1. Project Overview & Verified Technology Stack

InterviewGPT is an AI-assisted technical, SQL, system design, behavioral, and resume-driven interview preparation SaaS built as a TypeScript monorepo (`client/`, `server/`, `shared/`, `supabase/`).

### Technology Stack (Observed from `client/package.json` & `server/package.json`)

| Layer                     | Technology / Library                                   | Version (`d7d95a04` Prod / Dev Head)                                       | Verified Purpose                                                                              |
| :------------------------ | :----------------------------------------------------- | :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| Frontend UI               | React + Vite + TypeScript                              | `18.3.1` / `5.4.11` / `5.7.3`                                              | Lazy-loaded SPA (`App.tsx`) with custom CSS variable tokens & Tailwind (`3.4.17`)             |
| Routing & Client State    | `react-router-dom`, `@tanstack/react-query`, `zustand` | `7.18.7`, `5.64.2`, `4.5.5`                                                | Protected/public routing, API caching, auth/session/theme stores                              |
| Forms & Validation        | `react-hook-form`, `@hookform/resolvers`, `zod`        | `7.54.2`, `7.0.20`, `4.6.7`                                                | Login, Signup, Settings profile & leaderboard privacy validation                              |
| Editor & Charts           | `@monaco-editor/react`, `monaco-editor`, `recharts`    | `4.7.0`, `0.58.0`, `2.15.0`                                                | Self-hosted code/SQL editor + lazy-loaded SVG analytics charts                                |
| Observability (FE)        | `@sentry/react`                                        | `11.27.0`                                                                  | Consent-gated error boundary & telemetry (`ConsentBanner.tsx`)                                |
| Backend Runtime           | Node.js `22.x` + Express + TypeScript                  | `5.3.0` / `5.7.3`                                                          | Modular REST + SSE API (`index.ts` -> `app.ts`) & separate worker (`worker.ts`)               |
| Auth & Database           | `@supabase/supabase-js` + PostgreSQL 15+ (`pgvector`)  | `2.49.4`                                                                   | Direct browser PKCE auth, server `service_role` DB/Storage/Auth Admin, Realtime               |
| Cache & Distributed Locks | `ioredis` (Upstash Redis TLS) + PostgreSQL fallbacks   | `5.4.2`                                                                    | Atomic Lua rate limits (`HybridWindowStore`), auth invalidation pub/sub, caching, locks       |
| AI Providers              | Google Gemini REST (`fetch`) + `openai` SDK            | `openai 7.74.1`                                                            | Primary `gemini-2.5-flash`, automatic failover to `gpt-4o-mini`, `text-embedding-3-small`     |
| Billing & Email           | `stripe` + `resend`                                    | `stripe 17.7.0` / `resend ^6.51.2` (prod) \| `^4.1.2` (dev `package.json`) | Checkout, Billing Portal, signed webhooks, gated transactional emails (`EMAIL_ENABLED=false`) |
| Resume & PDF              | `multer` + `unpdf`                                     | `2.5.0`, `3.1.0`                                                           | 10 MB / 20-page PDF upload, `%PDF-` magic byte verification, 5s extraction timeout            |
| Logging & Metrics         | `pino`, `pino-http`, `@sentry/node`                    | `10.4.0`, `11.0.0`, `11.28.0`                                              | Redacted structured JSON logs, Prometheus `/metrics`, Sentry error reporting                  |
| Shared Contracts          | `shared/types.ts`                                      | Local TS types                                                             | `Plan`, `SessionMode`, `MockStrictness`, `MockPhase`, `HiringVerdict`, `MockScorecard`        |

---

## 2. Overall Architecture & Component Communication

### Entry Points

- **Frontend (`client/src/main.tsx` & `client/src/App.tsx`):** Initializes consent-gated Sentry (`initSentry()`), wraps app in `AppErrorBoundary`, `QueryClientProvider` (`staleTime: 30_000`, `refetchOnWindowFocus: false`), `BrowserRouter`, `Toaster`, and `ConsentBanner`. Public navbar (`Navbar.tsx`) renders on `/`, `/auth/callback`, `/login`, `/signup`, `/terms`, `/privacy`, `/refund`, and unauthenticated `/pricing`. Authenticated app routes wrap children inside `AppShellLayout` (`Sidebar.tsx` + `MobileBottomNav.tsx` + `AccountMenu.tsx`), with focus-mode overlay hiding navigation during active mock interviews (`useAppShellOverlay`).
- **Backend API (`server/src/index.ts` & `server/src/app.ts`):** Validates API environment (`validateConfig(process.env, { role: "api" })`), checks paired Stripe billing env vars (`assertStripeBillingConfig()`), waits for DB schema parity (`assertRequiredSchema()`), then starts Express listening with Helmet security headers, `TRUST_PROXY_HOPS` proxy depth, CORS origin allowlist (`parseCorsOrigins`), `compression` (skipping `text/event-stream`), Pino request ID logging, raw-body webhook mounts, `/health`, `/ready`, `/metrics`, and `/api/v1` + `/api` routers behind `globalApiLimiter`.
- **Background Worker (`server/src/worker.ts`):** Validates worker environment (`validateConfig(process.env, { role: "worker" })`), checks `assertRequiredSchema()`, and starts four independent loops:
  1. `startSessionQueueWorkerLoop(5_000)` (`jobs/queue.ts`): Polls Postgres `claim_next_job('sessions')` for `mock_completion` and `account_deletion` jobs.
  2. `startSpacedRepetitionScheduler()` (`jobs/spacedRepetition.ts`): Hourly sweep creating in-app notifications (`notifications`) and optional emails when `EMAIL_ENABLED=true`.
  3. `startAnnualQuestionRefreshScheduler()` (`jobs/annualQuestionRefresh.ts`): 24h distributed-locked refresh inserting annual curated + Gemini questions into `public.questions`.
  4. `startAiLogRetentionScheduler()` (`jobs/aiLogRetention.ts`): 24h distributed-locked purge deleting `ai_evaluation_logs` rows older than 30 days.
  - _Important operational behavior:_ Enqueuers in `jobs/queue.ts` also schedule `setImmediate(() => void processPendingSessionJobs())` inside the API process (when `NODE_ENV !== "test"`), so `mock_completion` and `account_deletion` jobs execute promptly even on single-service deployments without a separate worker, though scheduled cron loops only run in `worker.ts`.

---

## 3. Architecture Diagrams (Verified Against Implementation)

### 3.1 Overall System Architecture

```mermaid
flowchart LR
  Browser["Browser SPA (React 18 + Vite)"] -->|PKCE Auth & Token Refresh| SupaAuth["Supabase Auth"]
  Browser -->|Realtime Postgres Changes| SupaRT["Supabase Realtime (evaluations)"]
  Browser -->|REST JSON + SSE| API["Express API Server (Node 22)"]
  API -->|JWKS / HS256 / Service Role| SupaDB["Supabase Postgres + Private Storage (resumes)"]
  API -->|Lua Rate Limits, PubSub, Cache, Locks| Redis["Upstash Redis (Memory/Postgres Fallback)"]
  API -->|Primary AI (gemini-2.5-flash)| Gemini["Google Gemini REST API"]
  API -->|Failover AI + Embeddings| OpenAI["OpenAI API (gpt-4o-mini)"]
  API -->|Checkout, Portal, Billing Cleanup| Stripe["Stripe API"]
  Stripe -->|Signed Raw Webhook| API
  API -->|Judge0 / Piston HTTP (disabled in prod)| Sandbox["External Code Sandbox"]
  Worker["Worker Process (worker.ts)"] -->|claim_next_job + Advisory/Redis Locks| SupaDB
  Worker -->|Redis Locks| Redis
  Worker -->|Scorecards & Annual Refresh| Gemini
  Worker -->|Scorecard Failover| OpenAI
  Worker -->|Cancel Sub / Delete Customer| Stripe
  Worker -->|Gated by EMAIL_ENABLED=false| Resend["Resend API"]
```

### 3.2 Authentication & Session Lifecycle Flow

```mermaid
sequenceDiagram
  participant U as User Browser
  participant App as App.tsx / useAuth.ts
  participant SB as Supabase Auth SDK
  participant API as Express Auth & Middleware
  participant RD as Redis (Invalidate/Revoke)
  participant DB as public.profiles

  U->>App: Open /login or /signup or OAuth Callback
  App->>SB: signInWithPassword / signUp / exchangeCodeForSession(PKCE)
  SB-->>App: JWT Session (access_token + refresh_token) in localStorage
  App->>API: GET /api/auth/me (Bearer JWT)
  API->>RD: isTokenRevoked(sha256(token))
  API->>API: Verify JWT locally (HS256 or JWKS RS256/ES256, iss, aud, role)
  API->>DB: SELECT * FROM profiles WHERE id = sub (upsert if missing)
  API-->>App: 200 { profile, user, plan, entitlements, usage }
  Note over U,API: On API 401 -> Axios interceptor calls refreshSessionOnce -> retries request
  U->>App: Click Sign out
  App->>App: Clear answer + voice drafts from localStorage
  App->>API: POST /api/auth/logout
  API->>RD: SET auth:revoked:<hash> EX ttl + PUBLISH auth:invalidate
```

### 3.3 Practice Session Creation & Execution Flow

```mermaid
sequenceDiagram
  participant UI as Dashboard / QuestionBank / Packs
  participant Hook as useStartPractice.ts
  participant API as Express /api/sessions
  participant Repo as sessionRepository.ts
  participant RPC as Postgres create_session_with_questions
  participant Ed as Session.tsx & useAnswerDraft

  UI->>Hook: requestStart(mode, topic, company, resumeId)
  alt Not resume-backed or single-question launch
    Hook->>API: GET /api/sessions/active-match
    API->>Repo: findActiveMatchingSession (active + mode + topic + company + resumeId)
    API-->>Hook: Matching active session or null
    opt Active match found
      Hook-->>UI: ActiveSessionPrompt (Resume or Start fresh)
    end
  end
  Hook->>API: POST /api/sessions
  API->>RPC: Atomic insert sessions + session_questions
  API-->>UI: 201 { session, sessionQuestions } (expected_answer scrubbed)
  UI->>Ed: Navigate /session/:id & type/code answer
  Ed->>Ed: Persist localStorage draft keyed by user:session:question
  Ed->>API: POST /api/sessions/:id/answer (rejects 409 if abandoned/completed)
  API->>DB: Save answer + clear prior evaluations
  Ed->>Ed: clearDraft() ONLY on HTTP 200; keep draft on 409
```

### 3.4 AI Evaluation & Quota Flow

```mermaid
sequenceDiagram
  participant UI as Session.tsx
  participant Ctrl as evaluateController.ts
  participant Ent as entitlements.ts
  participant Eval as evaluator.ts
  participant Emb as OpenAI Embeddings
  participant Gem as Gemini (gemini-2.5-flash)
  participant OAI as OpenAI (gpt-4o-mini)
  participant DB as Supabase Postgres

  UI->>Ctrl: POST /api/evaluate { sessionQuestionId }
  Ctrl->>DB: Check ownership & existing completed evaluation (idempotency unless ?force=true)
  Ctrl->>Ent: consumeEvaluationQuota (UTC day key, Free=5, Pro=200)
  Ctrl->>Eval: evaluateSessionQuestion()
  opt storedEmbedding exists & OPENAI_API_KEY set
    Eval->>Emb: generateEmbedding(userAnswer)
    alt cosineSimilarity < 0.15
      Eval->>DB: Save off-topic score=5, update skills/streak
    end
  end
  Eval->>Gem: evaluateWithGemini (up to 2 rubric validation attempts + 4 HTTP retries)
  alt Gemini fails & OPENAI_API_KEY configured
    Eval->>OAI: Failover evaluateWithLlm (GPT-4o-mini, 2 validation attempts)
  end
  Eval->>Eval: normalizeAndVerifyEvaluation() -> recompute score from rubric_breakdown
  alt Both fail or invalid breakdown
    Eval->>DB: Save status='failed', score=null
    Ctrl->>Ent: refundEvaluationQuota()
    Ctrl-->>UI: 503 + "Retry evaluation" button (draft stays saved)
  else Success
    Eval->>DB: Upsert evaluation, upsert_user_skill_atomic, record_user_activity_streak, record_user_token_usage
    Ctrl-->>UI: 200 { evaluation } (or Realtime event)
  end
```

### 3.5 Database Entity-Relationship Diagram

```mermaid
erDiagram
  auth_users ||--|| profiles : "id (on delete cascade)"
  categories ||--o{ questions : "category_id"
  categories ||--o{ sessions : "category_id"
  profiles ||--o{ questions : "owner_user_id (private mock Qs)"
  sessions ||--o{ questions : "session_id (private mock Qs)"
  profiles ||--o{ sessions : "user_id"
  sessions ||--o{ session_questions : "session_id"
  questions ||--o{ session_questions : "question_id"
  session_questions ||--o| evaluations : "session_question_id (unique)"
  profiles ||--o{ evaluations : "user_id"
  questions ||--o{ evaluations : "question_id"
  profiles ||--o{ user_skills : "user_id, topic unique"
  profiles ||--o{ resumes : "user_id"
  profiles ||--o{ mock_messages : "user_id"
  sessions ||--o{ mock_messages : "session_id"
  profiles ||--o{ notifications : "user_id"
  profiles ||--o{ usage_counters : "user_id, metric, period_key PK"
  profiles ||--o{ leaderboard_weekly : "user_id (legacy)"
  profiles ||--o{ ai_evaluation_logs : "user_id (30d purge)"
```

### 3.6 Stripe Payment & Webhook Flow

```mermaid
sequenceDiagram
  participant User as Browser (Pricing / Settings)
  participant API as /api/stripe/*
  participant Stripe as Stripe API
  participant WH as POST /api/v1/stripe/webhook
  participant DB as stripe_events & profiles

  User->>API: POST /api/stripe/create-checkout { interval }
  API->>DB: Check active Pro subscription (409 + portalUrl if active)
  API->>Stripe: Create customer (idempotent) + Checkout Session (server priceId)
  API-->>User: { url } -> Redirect to Stripe Checkout
  Stripe->>WH: Signed Event (stripe-signature verified)
  WH->>DB: claimStripeEvent (insert processing / reclaim failed or >5m stale)
  alt checkout.session.completed
    WH->>WH: Require payment_status in ('paid', 'no_payment_required')
    WH->>DB: Set plan='pro', billing_past_due=false (if not stale event)
  else customer.subscription.* / invoice.paid / invoice.payment_failed
    WH->>DB: Map status -> plan='pro'|'free', billing_past_due=true|false
  else charge.refunded (full) or charge.dispute.created
    WH->>DB: Downgrade plan='free', clear sub / flag billing_past_due
  end
  WH->>DB: Mark stripe_events.status='done' + invalidateAuthCache(userId)
  User->>API: GET /api/stripe/portal (Settings -> Manage billing)
  API->>Stripe: billingPortal.sessions.create
  API-->>User: { url } -> Open Stripe Customer Portal
```

### 3.7 Background Worker & Gated Email Flow

```mermaid
flowchart TD
  Queue["Postgres jobs table (queue='sessions')"] -->|claim_next_job SKIP LOCKED + >10m reclaim| WorkerLoop["processPendingSessionJobs()"]
  APIEnqueue["API Enqueue (mock complete / DELETE /me)"] -->|setImmediate outside test| WorkerLoop
  WorkerLoop -->|job_type='mock_completion'| Scorecard["generateMockScorecard() (Gemini -> OpenAI -> Local)"]
  Scorecard --> EmailCheck{"EMAIL_ENABLED === true && RESEND_API_KEY?"}
  EmailCheck -->|Yes & user opted in| ResendMock["Resend Email (escapeHtml)"]
  EmailCheck -->|No (EMAIL_ENABLED=false)| SkipMock["Skip email; save metadata.reportEmail.status='skipped'"]
  WorkerLoop -->|job_type='account_deletion'| DelJob["1. Mark deletion_requested_at; 2. Stripe Cancel Sub and Del Customer; 3. Remove Storage PDFs; 4. Delete child rows, jobs, profile; 5. auth.admin.deleteUser"]
  CronWorker["worker.ts Cron Schedulers"] -->|withDistributedLock (Redis / Postgres lease)| Jobs["spacedRepetition (1h): notifications and gated email; annualQuestionRefresh (24h): curated and Gemini Qs; aiLogRetention (24h): delete logs over 30d"]
```

### 3.8 Production & Development Deployment Topology

```mermaid
flowchart LR
  subgraph Production["Production Environment (Vaibhav1930/Interview-GPT)"]
    ProdGit["GitHub main @ d7d95a04 (old-origin)"] --> ProdFE["Render Static Site: interview-gpt-3i1i.onrender.com"]
    ProdGit --> ProdBE["Render Web API: interviewgpt-z7ns.onrender.com"]
    ProdGit -.->|"Blueprint target (unverified live worker)"| ProdWK["Worker Service (worker.ts)"]
    ProdFE -->|VITE_API_URL + PKCE| ProdBE
    ProdBE --> ProdSupa["Supabase Prod: khxolzqbchsynbnkefde (001..019 applied)"]
    ProdBE --> ProdRedis["Upstash Redis (/ready ok)"]
  end

  subgraph Development["Development / Staging Environment (2k22csai2213277/Interviewgtp-development)"]
    DevGit["GitHub main @ c833faf4 (origin)"] --> DevFE["Render Static Site: interviewgtp-development-1.onrender.com"]
    DevGit --> DevBE["Render Web API: interviewgtp-development-2.onrender.com"]
    DevFE -->|VITE_API_URL + PKCE| DevBE
    DevBE --> DevSupa["Supabase Staging: ujeqfvuvkaslgymocueo (001..019 applied)"]
    DevBE --> DevRedis["Staging Redis (/ready ok)"]
  end
```

---

## 4. Complete User Flows (22 Traced Journeys)

### Flow 1: User Registration (Email & Google OAuth)

- **Frontend Entry:** `client/src/pages/Signup.tsx` -> `useAuth().signupMutation` or `supabase.auth.signInWithOAuth`.
- **Files & Functions:** `Signup.tsx` (`schema`, `googleSignup`), `useAuth.ts` (`signupMutation`, `finishAuth`), `AuthCallback.tsx`, backend alternative `server/src/routes/auth.ts` (`POST /signup`, `validatePasswordPolicy`, `verifyTurnstileToken`).
- **API / Auth Calls:**
  - _Observed browser path:_ Frontend calls **Supabase Auth directly** via `supabase.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo } })` (with `flowType: "pkce"`), bypassing Express `POST /api/v1/auth/signup`. Google OAuth redirects to `Supabase /auth/v1/callback` -> `/auth/callback`.
  - _Express path (tested/CLI):_ `POST /api/v1/auth/signup` `{ email, password, fullName, captchaToken? }` rate-limited by `signupLimiter` (`5 req/hr/IP`).
- **Auth & Authz:** Public (unauthenticated). Production sets `ALLOW_UNVERIFIED_SIGNUP=false`; DB trigger `handle_new_user()` inserts `public.profiles` with `plan='free'`.
- **DB Tables:** `auth.users`, `public.profiles` (`id`, `email`, `full_name`, `avatar_url`, `plan='free'`).
- **Success Path:** When confirmation is required, user receives verification toast and navigates to `/login`. When session exists immediately, `useAuth` stores session in Zustand + `localStorage` (`interviewgpt-auth-session`), invalidates `["auth", "me"]`, navigates to `/dashboard`, and `GET /api/auth/me` syncs profile & browser timezone.
- **Failure Path:** Prod `Signup.tsx` rejects passwords `<12` chars or missing uppercase/lowercase/digit/symbol before submitting. API `/signup` enforces `validatePasswordPolicy` (`COMMON_PASSWORDS`, single repeated char, email local-part substring) + `verifyTurnstileToken` when `TURNSTILE_ENABLED=true`.
- **Tests:** `client/src/tests/appFlows.test.tsx`, `client/src/tests/authCallback.test.tsx`, `server/tests/authHardening.test.ts`.
- **Gaps / Nuances:** (1) Browser signup calls Supabase directly, so Express `COMMON_PASSWORDS`, `signupLimiter`, and `verifyTurnstileToken` are bypassed in the UI. (2) `Signup.tsx` has no Turnstile widget yet (`TURNSTILE_ENABLED` remains `false`). (3) Dev `origin/main` (`c833faf4`) still enforces `10` chars instead of `12`.

### Flow 2: Login, Token Refresh, and Logout

- **Frontend Entry:** `client/src/pages/Login.tsx`, `client/src/components/layout/AccountMenu.tsx`.
- **Files & Functions:** `Login.tsx` (`loginMutation`, `googleLogin`), `AuthCallback.tsx` (`finishOAuth`), `App.tsx` (`bootstrapAuth`, `onAuthStateChange`), `services/api.ts` (`refreshSessionFromSupabase`, Axios interceptors), `useAuth.ts` (`logoutMutation`), `server/src/middleware/authMiddleware.ts` (`authMiddleware`, `verifyJwtLocally`), `server/src/routes/auth.ts` (`POST /login`, `POST /refresh`, `POST /logout`).
- **Requests & Responses:**
  - Browser `signInWithPassword` -> `{ user, session }` -> followed by `GET /api/auth/me` returning `{ profile, user, plan, entitlements, usage }`.
  - Logout -> `POST /api/auth/logout` returns `204` (`revokeAuthToken` + `auth.admin.signOut`).
- **Auth Validation (`authMiddleware.ts`):** Checks bearer token -> `isTokenRevoked(sha256(token))` (Redis + local Map) -> `getCachedUser()` (60s TTL) -> `verifyJwtLocally()` (`iss === <SUPABASE_URL>/auth/v1`, `aud === 'authenticated'`, `role === 'authenticated'`, HS256 or JWKS RS256/ES256 signature) -> fallback `authClient.auth.getUser(token)` -> loads/upserts `profiles` -> rejects `deletion_requested_at` with HTTP `403`.
- **Success / Failure:** On API `401`, Axios `api.ts` deduplicates `refreshSessionFromSupabase()` and retries once; if refresh fails, logs out **without clearing local answer/voice drafts** (`authStore.ts:22`). Explicit `logoutMutation` clears `clearAllAnswerDrafts()`, `clearAllVoiceDrafts()`, `speechSynthesis`, React Query cache, calls `supabase.auth.signOut({ scope: "local" })`, and best-effort posts `/api/auth/logout`.
- **Tests:** `authHardening.test.ts`, `authDistributedCache.test.ts`, `middlewareAndServicesCoverage.test.ts`, `appFlows.test.tsx`, `answerDrafts.test.tsx`.

### Flow 3: Password Reset and Authentication Recovery

- **Frontend Entry:** `client/src/pages/Login.tsx` ("Forgot password?" button -> `handlePasswordReset`).
- **Files & Functions:** `Login.tsx:42-60`, `App.tsx:80-90`, `AuthCallback.tsx`, backend `server/src/routes/auth.ts:292-327` (`POST /forgot-password`, `POST /reset-password`).
- **Mechanism:** `Login.tsx` calls `supabase.auth.resetPasswordForEmail(email, { redirectTo: "${origin}/login" })`. Backend separately provides `POST /api/v1/auth/forgot-password` (rate-limited `5/hr`, enumeration-safe `{ ok: true }`) and authenticated `POST /api/v1/auth/reset-password` (requires current strong password policy + revokes tokens).
- **Incomplete / Missing Step (Confirmed Gap):** There is **no** frontend "Set new password" page, recovery modal, `PASSWORD_RECOVERY` listener, or call to `POST /api/auth/reset-password` / `supabase.auth.updateUser` anywhere in `client/src/`. Additionally, `lib/supabase.ts` sets `detectSessionInUrl: false`, and `App.tsx` redirects `/login?code=...` or `/login#access_token=...` to `/auth/callback`, which only handles `?code=` and navigates to `/dashboard` rather than letting users set a new password.

### Flow 4: User Profile Creation, Timezone Sync, and Settings Updates

- **Frontend Entry:** `client/src/pages/Settings.tsx` (`Settings` form) + silent timezone sync in `client/src/hooks/useAuth.ts`.
- **API Endpoints:** `GET /api/auth/me`, `PATCH /api/auth/me`, `GET /api/auth/me/export` (`server/src/routes/auth.ts`).
- **Request / Response:** `PATCH /api/auth/me` accepts `{ fullName, targetRole, targetCompanies, timezone, mockReportEmailsEnabled, spacedRepetitionRemindersEnabled, leaderboardOptIn, leaderboardDisplayName }` and returns `{ profile }`.
- **Auth & DB Protection:** `authMiddleware` required; `timezoneChangeMiddleware` limits timezone changes (`3/day`). Postgres `003`/`008`/`016`/`019` column grants + `guard_profile_sensitive_columns()` prevent modifying `plan`, `stripe_*`, `streak_days`, `email`, etc. `mockReportEmailsEnabled` persists inside Supabase `auth.users.user_metadata` via `auth.admin.updateUserById`.
- **Success / Failure:** `Settings.tsx` validates dirty state, only sends `leaderboardOptIn`/`leaderboardDisplayName` when dirty (safe pre-019 compat), invalidates `["auth", "me"]` & `["analytics", "leaderboard"]`, and shows `Saved` / `Unsaved changes` pill. Note `timezone` auto-sync updates `UTC` profiles silently on load when browser IANA TZ differs.
- **Tests:** `phase8Pages.test.tsx`, `leaderboardPrivacySettings.test.tsx`, `leaderboardDisplayName.test.ts`, `authHardening.test.ts`, `rlsMigration.test.ts`.

### Flow 5: Dashboard Loading & Overview Session Management

- **Frontend Entry:** `client/src/pages/Dashboard.tsx`.
- **APIs Invoked:** Parallel queries: `GET /api/analytics/summary`, `GET /api/analytics/skills`, `GET /api/analytics/due-reviews`, `GET /api/sessions?cursor=0&limit=10`, `GET /api/questions/topics`, `GET /api/resume`. Also `PATCH /api/sessions/:id/abandon` (Discard button) & `GET /api/sessions/active-match`.
- **Success / Failure:** Displays next action (`Continue <active session>` with `Resume` / `Discard` confirmation modal keeping existing evaluations + `Start focused practice` by Topic or Resume) _above_ metrics (`Completed sessions`, `Average answer score` with graded count denominator, `Strongest topic`, `Answers this week`). Strict `DataState` & `QueryErrorBanner` distinguish loading, error (with retry), and empty states.
- **Tests:** `dashboardPhase3.test.tsx`, `pagesCoverage.test.tsx`, `sessionReuseAndAbandon.test.ts`.

### Flow 6: Resume Upload, Private Storage, PDF Parsing, and Deletion

- **Frontend Entry:** `Dashboard.tsx:302-375` or `MockLobby.tsx` (`resumesService.upload(file, aiConsent)` / `resumesService.remove(id)`).
- **Files & Functions:** `client/src/services/resumes.ts`, `server/src/routes/resume.ts` (`multer` 10 MB memory limit + `resumeUploadLimiter` 6 per 15 min), `server/src/controllers/resumeController.ts` (`uploadResume`, `listResumes`, `deleteResume`, `parseResumePdfSafely`, `hasPdfMagicHeader`), `server/src/lib/skillExtractor.ts`, `server/src/repositories/resumeRepository.ts`.
- **API & DB Flow:**
  - `POST /api/resume/upload` (multipart `resume` PDF + `aiConsent: "true"`). Verifies `application/pdf`, `%PDF-` magic header, explicit AI consent, `assertResumeUploadAllowed(user)` (`free=1`, `pro=20`), PDF `numPages <= 20` _before_ extracting text (5s timeout, 24k char slice), extracts skills via dictionary matching (`skillExtractor.ts`), uploads PDF to private bucket `resumes/<userId>/<uuid>-<sanitizedFilename>`, then inserts `public.resumes` row.
  - **Compensating cleanup (`resumeController.ts:113-125`):** If `insertOwnedResume` fails, immediately removes uploaded Storage object so no orphan PDF stays behind.
  - `DELETE /api/resume/:id`: Looks up owned resume, deletes Storage file first, then deletes `public.resumes` row.
- **Limitation / Finding:** Actual resume-grounded _question generation_ does **not** happen synchronously on `/upload` (`questionGenerationStatus: "pending"`). Questions are generated later when starting a resume-based practice or mock session (`loadResumeQuestions` or `/api/mock/start`), which currently uses **Gemini only** (no OpenAI failover in `topicQuestions.ts`).
- **Tests:** `resumePrivacyGovernance.test.ts`, `phase1Hardening.test.ts`, `securityRegression.test.ts` (B10 1,000-page zip-bomb PDF test), `userFlows.spec.ts`.

### Flow 7: Interview Creation & Active-Session Reuse Configuration

- **Frontend Entry:** `useStartPractice.ts` (used by `Dashboard.tsx`, `CompanyPacks.tsx`) and direct launch from `QuestionBank.tsx` (`useQuestionBank.ts`).
- **API Endpoints:** `GET /api/sessions/active-match` (`mode`, `topicFilter`, `companyFilter`, `resumeId`), `POST /api/sessions`.
- **Backend Flow:** `createSession()` checks `consumeMockSessionQuota` if `mode === "mock"`, resolves `questionId` (checking `assertQuestionAccessAllowed` for `is_premium`) OR `resumeId` (`loadResumeQuestions`) OR `loadTopicQuestions()`, then invokes atomic Postgres RPC `create_session_with_questions()` inserting into `sessions` and `session_questions` in one transaction and returning `sanitizeSessionQuestionsPayload(..., { revealExpectedAnswer: false })`.
- **Reuse & Double-Click Guard:** `useStartPractice.ts` locks `inFlightRef.current` against double-clicks; checks `active-match` strictly matching `(user_id, active, mode, topicFilter, company_filter, resumeId)` before prompting `ActiveSessionPrompt` (Resume vs Start fresh), and bypasses reuse matching on explicit `resumeId` or `questionId` launches.
- **Tests:** `sessionReuseAndAbandon.test.ts`, `dashboardPhase3.test.tsx`, `sessionIntegrity.test.ts`.

### Flow 8: Question Bank & AI-Generated Questions

- **Frontend Entry:** `QuestionBank.tsx`, `useQuestionBank.ts`, `QuestionFiltersBar.tsx`, `QuestionTable.tsx`, `QuestionDetailModal.tsx`, shared classifier `client/src/lib/questionFormat.ts`.
- **Backend Endpoints:** `GET /api/questions` (filters: `section`, `category`, `difficulty`, `company`, `topic`, `edition`, `search`, `sort`, `limit`, `cursor`), `GET /api/questions/edition`, `GET /api/questions/topics`, `GET /api/questions/daily`, `GET /api/questions/review`, `GET /api/questions/:id`, `POST /api/questions/refresh-edition` (hard-locked HTTP `403`).
- **Classification Parity & Hygiene:** Both `client/src/lib/questionFormat.ts` and `server/src/lib/questionFormat.ts` classify DSA & Frontend -> `coding`, Database -> `coding` only when `SQL_QUERY_PROMPT_PATTERN` asks to write a query (else `written`), everything else -> `written`. `listQuestions()` returns `meta: { hasCompanies, hasScores }` computed across the _entire filtered result set_ (not just current page) and strips `,()*%\` from search terms to prevent PostgREST `.or()` filter injection.
- **AI Generation Paths:**
  1. `ensureTopicQuestions()` (`topicQuestions.ts`) — calls Gemini when starting a session with a resolved `topicFilter`. **Notable behavior:** Always generates fresh `is_published: true` rows via Gemini rather than picking existing matching DB rows first, and fails with `503` if `GEMINI_API_KEY` is missing (no OpenAI failover).
  2. `loadResumeQuestions()` (`topicQuestions.ts`) — loads `resume.generated_question_ids` first or generates up to `limit` via Gemini (stripping PII via `wrapUntrustedBlock`, storing `is_published: true` without `owner_user_id` unless only accessed via ID; note `001` published policy exposes `is_published=true` if fetched directly!).
  3. `ensureAnnualQuestionBank()` (`questionRefresh.ts`) — worker-only daily job inserting curated edition bank + 4 Gemini questions.
- **Tests:** `questionBankPhase4.test.tsx`, `questionFormatParity.test.ts`, `questionFormatAndList.test.ts`, `questionsRefreshLockdown.test.ts`, `securityRegression.test.ts`.

### Flow 9: Practice, Code & Voice-Mode Interview Execution

- **Frontend Entry:** `Session.tsx` (`/session/:id`), `useSession.ts`, `AnswerEditor.tsx`, `MonacoCodeEditor.tsx`, `useAnswerDraft.ts`.
- **Execution & Sandbox:**
  - `Session.tsx` renders Split view / Code / Written tabs (`mode === "code"` puts Code first; `"practice"` puts Written first; `"voice"` renders transcript box).
  - Unsaved work saves immediately to `localStorage` keyed `interviewgpt:draft:<userId>:<sessionId>:<questionId>` alongside server base snapshot (`baseWrittenAnswer`, `baseCodeAnswer`) to detect cross-device conflicts cleanly (`Keep server answer` vs `Use my draft`).
  - Code execution: `GET /api/code/languages` + `POST /api/code/run` (`codeRunLimiter` `25/min`, `32KB` code cap). Uses `Judge0Executor`, `PistonExecutor`, or `DisabledExecutor` (`503`). Production sets `CODE_EXEC_PROVIDER=disabled`, so UI hides Run Code and displays `"AI code review active"`.
  - Answer submission: `POST /api/sessions/:id/answer` checks session ownership, rejects `409` on `abandoned`/`completed` (keeping local draft on `409` so user can copy!), caps elapsed `timeSpent` against server `started_at + 60s`, clears old evaluations, and returns `sessionQuestion`. Completion (`PATCH /api/sessions/:id/complete`) transitions `active -> completed` atomically and averages completed scores.
- **Tests:** `answerDrafts.test.tsx`, `answerEditor.test.tsx`, `sessionIntegrity.test.ts`, `sessionReuseAndAbandon.test.ts`, `codeRunner.test.ts`, `phase8Pages.test.tsx`.

### Flow 10: Mock Interview Room (Start, Adaptive Turns, Studio, Recovery)

- **Frontend Entry:** `MockInterview.tsx`, `MockLobby.tsx`, `MockConnecting.tsx`, `MockStudio.tsx`, `useMockInterviewSession.ts`, `lib/mockSessionRestore.ts`, `useZaraSpeech.ts`, `useMockFocusEvents.ts`.
- **Backend Endpoints:** `POST /api/mock/start`, `POST /api/mock/respond` (SSE `chunk` + `meta` + `done`), `GET /api/mock/:id/report`, `POST /api/mock/integrity`, `PATCH /api/sessions/:id/complete`.
- **Server-Authoritative Flow:**
  - `/mock/start` consumes one monthly mock session and refunds it if startup fails. It checks résumé ownership when applicable, starts the timer, and stores Zara’s welcome in the transcript and `mock_messages`. New sessions start with `metadata.hasUnscoredIntro = true`, `question_count = 0`, and null `firstQuestion` and `sessionQuestion`.
  - The first `/mock/respond` sends the introduction without a `sessionQuestionId`. Zara uses it as context for the first private question. This exchange has no evaluation or scorecard entry. The client reads the question ID from the SSE `meta` event and includes it with subsequent answers. Existing sessions without the marker keep their original first graded question.
  - On graded turns, the server evaluates the saved answer and updates `sessions.overall_score`. It uses the stored interview settings and transcript to generate each follow-up. Chat and speech use the question body. The title remains available for the scorecard. The server enforces the session duration and a limit of 15 graded questions.
  - **Studio UX & Recovery:** Hides navigation via inert app overlay while `stage !== "lobby"`, supports browser TTS (`window.speechSynthesis` mute toggle), browser Web Speech dictation (no server audio), fullscreen + tab-switch telemetry (`/mock/integrity`), confirms before Exit, preserves typed answers on offline/network failure with Retry, and restores active sessions across page refresh via `sessionStorage` (`interviewgpt:active-mock-session`) + URL `?session=` -> `GET /api/mock/:id/report`.
- **Tests:** `mockRoomPhase5.test.tsx`, `mockServerState.test.ts`, `mockEngine.test.ts`, `aiFailoverAndQuota.test.ts`.

### Flow 11: AI Evaluation, Rubric Bounds, and Failover

- **Frontend Entry:** `Session.tsx` -> `useEvaluate.ts` -> `POST /api/evaluate` (and `POST /api/mock/respond`).
- **Backend Logic (`evaluateController.ts`, `evaluator.ts`):**
  - Coalesces duplicate in-flight evaluation keys (`userId:sqId:force|idempotent`), checks completed cached evaluation unless `force=true`, reserves `evaluations_daily` quota (`free=5/day`, `pro=200/day`).
  - Optional OpenAI embedding check (`cosineSimilarity < 0.15` assigns off-topic score `5`).
  - Primary AI call uses `evaluateWithGemini` (`gemini-2.5-flash`, `enableThinking: true`, 4 HTTP retries via `CircuitBreaker` + 2 schema/bounds retries). If Gemini fails and `OPENAI_API_KEY` exists, fails over to `evaluateWithLlm` (`gpt-4o-mini`).
  - `normalizeAndVerifyEvaluation()` validates criteria against question rubric bounds (`correctness<=40`, `depth<=25`, `examples<=20`, `clarity<=15` default) and recomputes `score` from the breakdown sum (blocking prompt-injection score inflation).
  - Logs SHA-256 answer hash (unless `LOG_FULL_EVAL_ANSWER_TEXT=true`) in `ai_evaluation_logs`, upserts `evaluations`, calls `upsert_user_skill_atomic`, `record_user_activity_streak`, `record_user_token_usage`, invalidates Redis/local analytics caches.
  - **Failure Path:** Writes `evaluations.status='failed'`, `score=null`, calls `refundEvaluationQuota()`, returns `503`. Frontend `Session.tsx` shows `"Retry evaluation"` while keeping the submitted answer saved!
- **Tests:** `evaluator.test.ts`, `evaluatorBounds.test.ts`, `aiEvaluationSafety.test.ts`, `aiFailoverAndQuota.test.ts`, `evaluateIdempotency.test.ts`, `goldenEvalHarness.test.ts`.

### Flow 12: Hiring Scorecard Generation & Session Results Display

- **Frontend Entry:** `client/src/pages/SessionResults.tsx` (`/sessions/:id/results`), `lib/pdf.ts`.
- **Backend Flow:** On `PATCH /api/sessions/:id/complete` for `mode === "mock"`, API sets `metadata.scorecardStatus = "queued"` and enqueues `mock_completion` in `public.jobs`. Worker (or `setImmediate`) executes `generateMockScorecard()` (`Gemini -> OpenAI -> buildLocalScorecard`), computes `verdict` (`Hire`/`Lean Hire`/`No Hire`), rubric averages, red flags, and per-question `"What you said vs. Top 1% answer"` comparisons, saves to `sessions.metadata.scorecard`, and marks `scorecardStatus = "completed"` (or `"failed"` after 5 attempts).
- **Frontend Polling & Export:** `SessionResults.tsx` polls `GET /api/sessions/:id/results` every `4000ms` while `scorecardStatus` is `queued|processing|pending`, offers `Retry scorecard` (`POST /api/sessions/:id/scorecard/retry`) on `failed`, only labels topics `< 70%` (`LOW_SCORE_THRESHOLD`) as `"weakest areas"`, generates client-side PNG share cards via `<canvas>`, and generates client-side PDFs (`createTextPdfBlob`) previewed via `blob:` `<iframe>` (allowed by updated `_headers` `frame-src blob:`).
- **Tests:** `phase8Pages.test.tsx`, `dependenciesAndPdf.test.ts`, `backgroundWorker.test.ts`, `mockServerState.test.ts`.

### Flow 13: Interview History & Session Abandonment

- **Frontend Entry:** `Dashboard.tsx` (Recent Sessions list/table) & `QuestionBank` / `CompanyPacks` match prompts.
- **API:** `GET /api/sessions?cursor=&limit=`, `GET /api/sessions/:id`, `GET /api/sessions/:id/status`, `PATCH /api/sessions/:id/abandon`.
- **Behavior:** `abandonOwnedSession()` updates `status = 'abandoned'` ONLY if `status = 'active'` and owned by `auth.uid()`, preserving `session_questions` and `evaluations`. Once `abandoned`, `/answer` and `/complete` reject requests with `409`.
- **Tests:** `sessionReuseAndAbandon.test.ts`, `dashboardPhase3.test.tsx`, `idorMatrix.test.ts`.

### Flow 14: Analytics & Skill Mastery Tracking

- **Frontend Entry:** `client/src/pages/Analytics.tsx`, `LazyCharts.tsx`, `ScoreLineChart.tsx`, `TopicBarChart.tsx`, `StreakCalendar.tsx`, `SkillHeatmap.tsx`.
- **Backend Endpoints (`analyticsController.ts`):** `GET /api/analytics/summary`, `/skills`, `/scores?range=7d|30d|all`, `/weak-areas`, `/activity`, `/due-reviews`, `POST /api/analytics/due-reviews/read`. (`PATCH /analytics/skills` was permanently removed!)
- **Server-Side Bundle Cache:** `getUserAnalyticsBundle(userId)` caches completed sessions (`<=200`), completed evaluations (`<=500`), and practiced skills (`attempts > 0`) for 120s in Redis/memory (`analytics:bundle:<userId>`), invalidated on evaluation or session completion.
- **Skill Updates:** Driven exclusively server-side inside `evaluateSessionQuestion()` -> Postgres RPC `upsert_user_skill_atomic` (EMA `0.7*old + 0.3*score`, ease factor adjustment, next review interval `72h/24h/4h`).
- **Tests:** `phase7Pages.test.tsx`, `pagesCoverage.test.tsx`, `coverageExpansion.test.ts`, `timeConsistency.test.ts`.

### Flow 15: Weekly Leaderboard & Privacy Controls

- **Frontend Entry:** `client/src/pages/Leaderboard.tsx` + privacy controls in `Settings.tsx` (`client/src/lib/leaderboardPrivacy.ts`).
- **Backend Endpoints:** `GET /api/analytics/leaderboard` (`analyticsController.ts:192-275`), `PATCH /api/auth/me` (`auth.ts:143-161, 382-402`).
- **How It Works:** Aggregates completed `sessions` from the last 7 days (`overall_score IS NOT NULL`, `.limit(2000)`), queries ONLY `profiles.select("id, leaderboard_opt_in, leaderboard_display_name")` (never `full_name` or `email`), displays `leaderboard_display_name` ONLY when `leaderboard_opt_in === true` and valid (else `"Anonymous candidate"`), ranks top 20 by `totalPoints` then `avgScore`, and caches under `analytics:leaderboard` for 120s (invalidated immediately when user updates leaderboard settings in `/auth/me`).
- **Validation:** Trims/collapses whitespace, enforces `2..32` chars, rejects `@`, rejects reserved words (`admin`, `support`, `staff`, `interviewgpt`, `moderator`), and blocks `leaderboard_opt_in = true` without a valid display name in both app code and DB `CHECK` constraints (`019`).
- **Tests:** `leaderboardPrivacy.test.ts`, `leaderboardDisplayName.test.ts`, `leaderboardPrivacySettings.test.tsx`, `schemaCheck.test.ts`.

### Flow 16: Subscription Pricing, Checkout & Billing Portal

- **Frontend Entry:** `client/src/pages/Pricing.tsx`, `client/src/pages/Settings.tsx`.
- **Backend Endpoints:** `POST /api/stripe/create-checkout`, `GET /api/stripe/portal`.
- **Checkout Flow:** Unauthenticated users clicking Checkout go to `/signup`. Authenticated Free users post `{ interval: "monthly" | "annual", successUrl, cancelUrl }`. Server ignores any client price ID, maps `interval` -> `STRIPE_PRO_MONTHLY_PRICE_ID` / `STRIPE_PRO_ANNUAL_PRICE_ID`, validates `successUrl`/`cancelUrl` origins against `CORS_ORIGIN`, idempotently creates/reuses `stripe_customer_id`, checks if already Pro with active subscription (returning `409` + `portalUrl` to avoid duplicate subscriptions), and creates Checkout Session (`metadata: { userId }`).
- **Portal Flow:** Pro users click `"Manage billing"` in `Settings.tsx` (`openBillingPortal`), calling `GET /api/stripe/portal` -> `stripe.billingPortal.sessions.create` -> opens Stripe Customer Portal; Pricing disables `"Current plan"` & `"Included in your plan"` for Pro users.
- **Note:** Currently `STRIPE_*` keys are intentionally unset/paused for production live payments until Gate B launch readiness is complete.
- **Tests:** `phase8Pages.test.tsx`, `stripe.test.ts`, `userFlows.spec.ts`.

### Flow 17: Stripe Webhook Processing & Billing Integrity

- **Backend Route:** `POST /api/v1/stripe/webhook` and `POST /api/stripe/webhook` (`express.raw` mounted _before_ `express.json()` in `app.ts:111-112`).
- **Security & Idempotency:** Verifies `stripe-signature` via `stripe.webhooks.constructEvent`; claims event via `claimStripeEvent()` (`stripe_events.status`: `processing -> done | failed`, reclaims failed or `>=5m` stale processing rows); checks `last_stripe_event_at` to ignore stale out-of-order events (`isStaleEvent`); checks active `stripe_subscription_id` mismatch.
- **Handled Events:**
  - `checkout.session.completed`: Requires `payment_status === "paid" || "no_payment_required"` before activating `plan='pro'`.
  - `customer.subscription.{created,updated,deleted}`: Maps via `mapSubscriptionStatus` (`active|trialing` -> Pro; `past_due` -> Pro + `billing_past_due=true`; `canceled|unpaid|incomplete_expired` -> Free).
  - `invoice.payment_failed` / `invoice.paid`: Sets/clears `billing_past_due` (surfacing amber alert on `Settings.tsx`).
  - `charge.refunded`: On full refund (`amount_refunded >= amount`), downgrades to Free and clears `stripe_subscription_id`; logs partial refunds without downgrading.
  - `charge.dispute.created`: Logs critical error, downgrades to Free, sets `billing_past_due=true`.
- **Tests:** `stripe.test.ts`.

### Flow 18: Usage Quotas, Token Tracking, and Refunds

- **Backend Logic:** `server/src/services/entitlements.ts` + Postgres `usage_counters` + RPCs (`consume_usage_quota`, `refund_usage_quota`, `record_user_token_usage`).
- **Hard-Enforced Limits:**
  - `free`: `5` evaluations/day (`402 PLAN_UPGRADE_REQUIRED`), `1` mock interview/month (`402`), `1` stored resume (`402`), no premium questions (`402`).
  - `pro`: `200` evaluations/day (`429 PLAN_RATE_CAP_REACHED`), `50` mocks/month (`429`), `20` resumes (`429`), full premium question access.
  - `enterprise`: `1000` evals/day, `500` mocks/mo, `100` resumes.
- **Timezone Anti-Abuse:** Daily (`YYYY-MM-DD`) and monthly (`YYYY-MM`) period keys ALWAYS evaluate in **UTC** (`dailyPeriodKey("UTC")`) so rotating `profiles.timezone` cannot reset quotas.
- **Refunds:** Both `evaluateController.ts` and `routes/mock.ts` / `sessionController.ts` refund consumed quota atomically via `refund_usage_quota` when upstream evaluation or mock start fails. Token usage increments `usage_counters.tokens_used`.
- **Tests:** `entitlements.test.ts`, `aiFailoverAndQuota.test.ts`, `timeConsistency.test.ts`.

### Flow 19: Spaced Repetition Reminders & In-App Notifications

- **Worker Logic:** `server/src/jobs/spacedRepetition.ts` (`runSpacedRepetitionSweep()`), running hourly under distributed lock `"spaced-repetition-sweep"` (5 min TTL).
- **Flow:** Queries `user_skills` where `next_review_at <= now()` ordered ascending (limit `200`) -> loads matching `profiles` -> filters `spaced_repetition_reminders_enabled === true` & 20-hour cooldown -> inserts in-app `notifications` row -> sends email via Resend ONLY if `config.emailEnabled && config.resendApiKey` (using `escapeEmailHtml()`) -> stamps `spaced_repetition_last_notified_at`.
- **Frontend Consumption:** `Dashboard.tsx` fetches `GET /api/analytics/due-reviews` (30s cache) displaying due topics CTA; `POST /api/analytics/due-reviews/read` marks unread notifications read.
- **Tests:** `backgroundWorker.test.ts`, `coverageExpansion.test.ts`.

### Flow 20: Background Worker & Voice Practice Flows

- **20A — Background Worker (`worker.ts`, `jobs/queue.ts`, `jobs/distributedLock.ts`):**
  - Distributed locks prefer atomic Redis `SET PX NX` + Lua owner-checked delete, falling back to Postgres RPC `try_acquire_worker_lease` / `release_worker_lease`.
  - Session jobs use `claim_next_job('sessions')` (`FOR UPDATE SKIP LOCKED`, reclaiming `processing` locks older than `10 minutes` up to `max_attempts=5`), exponential backoff + jitter (`computeJobBackoffMs`), marking scorecards `failed` or alerting Sentry + `logger.fatal` for exhausted `account_deletion` dead-letters.
- **20B — Voice Practice (`VoiceSession.tsx`, `useSpeechRecognition.ts`, `routes/voice.ts`):**
  - Server-side `POST /api/v1/voice/transcribe` is permanently disabled (`410 Gone`). Voice Practice uses browser-native `SpeechRecognition` / `webkitSpeechRecognition` (`Web Speech API`), preserves drafts per `userId:questionId` in `localStorage` (`interviewgpt:voice-draft:*`), protects manual edits (`syncText()`), rebuilds results cleanly without word duplication across silence timeouts, stops mic cleanly on route change / `beforeunload` / `pagehide`, never invents a speaking score, and discloses browser vendor speech processing on `Privacy.tsx`.
- **Tests:** `voicePracticePhase6.test.tsx`, `backgroundWorker.test.ts`, `jobReclaimAndRetry.test.ts`, `phase1Hardening.test.ts`.

### Flow 21: Email Notifications & Kill Switch

- **Gated Paths:** (1) Mock interview scorecard email (`services/email/mockReportEmail.ts`), (2) Spaced-repetition reminders (`jobs/spacedRepetition.ts`).
- **Kill-Switch Enforcement:** Both check `config.emailEnabled` (`EMAIL_ENABLED=false` in prod/staging `render.yaml`, `render.staging.yaml`, and `.env.staging`) _before_ instantiating `new Resend(...)` or making outbound HTTP calls, returning `{ status: "skipped", reason: "Email sending is disabled (EMAIL_ENABLED=false)" }` while keeping in-app `notifications` functional.
- **XSS Prevention:** Both sanitize dynamic values (`title`, `body`, `verdict`, `overallSummary`, `strengths`, `gaps`, `suggestions`, `full_name`) using `escapeHtml` / `escapeEmailHtml`.
- **Tests:** `backgroundWorker.test.ts`, `coverageExpansion.test.ts`, `observability.test.ts`.

### Flow 22: Account Deletion & Associated Data Cleanup

- **Frontend Entry:** `Settings.tsx:417-453` ("Delete account" -> confirmation modal -> `deleteAccountMutation`).
- **Backend Flow:**
  1. `DELETE /api/auth/me` (`routes/auth.ts:465-492`) immediately sets `profiles.deletion_requested_at = now()` (causing `authMiddleware`, `/login`, and `/refresh` to return `403 "Account deletion is in progress"`), revokes the active JWT in Redis + local cache, enqueues `account_deletion` job (`idempotency_key: "account-deletion:<userId>"`), and returns `202 { status: "scheduled" }`.
  2. `runAccountDeletionJob()` (`jobs/accountDeletion.ts`) executes 5 ordered steps:
     - Step 1: Confirm `deletion_requested_at` + invalidate auth cache.
     - Step 2: If `stripeSubscriptionId` / `stripeCustomerId` exists, require `config.stripeSecretKey` (abort loudly if missing!) -> cancel Stripe subscription + delete Stripe customer (ignoring 404/resource_missing).
     - Step 3: List `resumes` rows + `resumes` bucket prefix `<userId>/`, remove all Storage PDFs, verify folder is empty.
     - Step 4: Delete rows across 9 user-owned tables, remove queued `jobs` matching `payload->>userId` or `payload->>email` (excluding active job ID, using parameterized `.eq()`), and delete `public.profiles` row (cascading FKs per `016`).
     - Step 5: Delete Supabase Auth user (`auth.admin.deleteUser(userId)`). On completion, redact `jobs.payload` to `{ userId, redacted: true }`.
  3. Frontend `Settings.tsx` clears answer drafts, clears voice drafts, signs out locally, clears query cache, and redirects to `/`.
- **Tests:** `accountDeletion.test.ts`, `account_deletion_coverage.sql`, `phase1Hardening.test.ts`.

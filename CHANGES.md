# Changes & Verification Log

All production-hardening changes tracked by phase on branch `hardening/production-ready`.

---

## Breaking changes
- **Code execution sandbox (`1.1`)**: Host-side `child_process` execution has been completely removed. When `CODE_EXEC_PROVIDER=disabled` (default in production and whenever `CODE_EXEC_URL` is unset), `POST /api/code/run` returns `503 Code execution unavailable` and `GET /api/code/languages` reports `available: false` per language. Configure `CODE_EXEC_PROVIDER=judge0|piston` and `CODE_EXEC_URL` to enable remote sandboxed execution.
- **Canonical JWT secret configuration (`1.4`)**: `render.yaml` and backend config now require `SUPABASE_JWT_SECRET` (replacing self-generated `JWT_SECRET`); unsigned/untrusted HS256 tokens are rejected unless `SUPABASE_JWT_SECRET` matches the project secret.
- **Hidden question content & session sanitization (`1.2`, `2.8`, `5`)**: Authenticated clients can no longer read `questions.expected_answer`, `model_answer_summary`, or `embedding` directly via PostgREST (`questions_public` view only) or API responses during active sessions or Free-tier views.
- **Client direct PKCE auth (`3.2`)**: Signup, login, and password reset flow directly through Supabase Auth PKCE rather than passing plaintext passwords through Express `/api/auth/*`.
- **AI evaluation rubric enforcement & quota refund (`A1`)**: `normalizeAndVerifyEvaluation` now derives bounds strictly from `question.rubric` (defaulting to `40/25/20/15`), rejects any over-range or sum-exceeding model output instead of scaling to 100, retries once, and fails with HTTP `503` (saving `status: "failed"`). Daily evaluation quota is refunded atomically via `refund_usage_quota` (`013_quota_refund.sql`) on provider/malformed AI failures so users are never penalized for upstream errors.
- **Asynchronous account deletion (`A5`)**: `DELETE /api/v1/auth/me` now returns HTTP `202` with `{ status: "scheduled" }` instead of synchronous `200`, immediately marks `profiles.deletion_requested_at` (blocking logins/tokens), and delegates ordered cancellation (`Stripe -> Storage -> Child Tables -> Profile -> Auth deleteUser`) to the durable `account_deletion` worker job.
- **UTC quota rollover & timezone rate limit (`B3`)**: Evaluation daily and mock monthly quotas now roll over strictly on UTC midnight/month regardless of `profiles.timezone`; `PATCH /api/v1/auth/me` rate-limits timezone updates to 3 per 24h.
- **Express 5 & Sentry v11 (`B6`)**: Upgraded `express` to `5.x` and `@sentry/node` to `11.x`; Express router introspection (`idorMatrix`) now reads `layer.rawPath`.
- **Startup & `/ready` schema self-check (`B7`)**: API and worker call `assertRequiredSchema()` on boot (and `/ready` verifies it live via `018_schema_self_check.sql`), failing fast if migrations `001`–`018` are incomplete.
- **Disabled code execution UI gating (`B8`)**: When `/api/v1/code/languages` reports no available sandbox, the client hides the `Run Code` button, console runner panel, and sandbox execution marketing while keeping Monaco code writing + AI rubric grading active.
- **Production legal placeholder guard (`C3`)**: Legal copy (`Terms`, `Privacy`, `Refund`) reads `VITE_LEGAL_*`; Vite fails production builds (`mode=production`) if bracketed placeholders remain.

## Migration steps
1. Ensure baseline schema `supabase/migrations/001_initial_schema.sql` and `002_annual_question_bank.sql` are applied in order on fresh databases (for vanilla Postgres CI/local containers, run `supabase/tests/ci_bootstrap.sql` first).
2. Apply `supabase/migrations/003_security_hardening.sql` (strict column/table grants, protected profile update trigger, `questions_public` view, and `SECURITY DEFINER` `search_path` hardening).
3. Apply `supabase/migrations/004_stripe_idempotency.sql` (`public.stripe_events` webhook deduplication and `profiles.billing_past_due` flag).
4. Apply `supabase/migrations/005_session_integrity.sql` (atomic session creation RPC, server-side evaluation/session completion idempotency, background job table `public.jobs`, and email idempotency constraints).
5. Apply `supabase/migrations/006_mock_server_state.sql` (`public.mock_messages` server-authoritative mock transcript table and private `owner_user_id` / `session_id` question scoping).
6. Apply `supabase/migrations/007_atomic_streaks_skills.sql` (`profiles.timezone` IANA column plus atomic `record_user_activity_streak` and `upsert_user_skill_atomic` SQL RPCs).
7. Apply `supabase/migrations/008_spaced_repetition_and_locks.sql` (`spaced_repetition_reminders_enabled`, `public.notifications`, `public.worker_locks`, and lease RPCs).
8. Apply `supabase/migrations/009_entitlements_usage_counters.sql` (`public.usage_counters` and atomic `consume_usage_quota` RPC).
9. Apply `supabase/migrations/010_token_usage_tracking.sql` (`record_user_token_usage` per-user token tracking RPC).
10. Verify RLS invariants post-migration by running `supabase/tests/rls_verification.sql` as an unprivileged/test database session against a staging snapshot first.
11. Apply `011_hot_query_indexes.sql` and `012_worker_lease_boolean_fix.sql` (hot query indexes and lease acquisition boolean return fix).
12. Apply `013_quota_refund.sql` through `018_schema_self_check.sql` (or run consolidated `supabase/apply_migrations_013_to_018.sql` in SQL Editor / `supabase db push`), followed by `NOTIFY pgrst, 'reload schema';`.
    - `013_quota_refund.sql`: atomic `refund_usage_quota` RPC.
    - `014_stripe_webhook_safety.sql`: `stripe_events.status`/`updated_at` two-phase processing + `profiles.last_stripe_event_at`.
    - `015_job_reclaim.sql`: stale processing lock reclaim (`> 10m`) in `claim_next_job`.
    - `016_account_deletion_cascade.sql`: guarded `deletion_requested_at` + `ON DELETE CASCADE` on user child tables.
    - `017_questions_public_free_only.sql`: excludes `is_premium = true` rows from `public.questions_public`.
    - `018_schema_self_check.sql`: `public.inspect_schema_requirements()` introspection RPC.

---

## Phase 1: Security Blockers

### 1.1 Sandboxed Code Execution (`server/src/services/codeRunner.ts`, `server/src/routes/code.ts`, `server/src/config.ts`, `server/package.json`)
- **What changed**:
  - Removed all `child_process` (`spawn`, `spawnSync`) and runtime `typescript` transpilation from the API process; moved `typescript` back to `devDependencies` in `server/package.json` and synced `server/package-lock.json`.
  - Introduced the `CodeExecutor` interface with `Judge0Executor`, `PistonExecutor`, and `DisabledExecutor`, selected via `CODE_EXEC_PROVIDER` (`judge0 | piston | disabled`, defaulting to `disabled`) + `CODE_EXEC_URL` / `CODE_EXEC_API_KEY`.
  - Updated `GET /api/code/languages` to inspect the active provider's live catalog instead of returning hardcoded `available: true`.
  - Added global concurrency limiting (`createConcurrencyLimiter`, configurable via `CODE_EXEC_MAX_CONCURRENT`) alongside the existing `codeRunLimiter` and 32KB/8KB payload size bounds.
- **Why**: Executing user-submitted TypeScript/JS/Python/SQL directly on the API container exposes host files, memory, CPU, and network to arbitrary RCE.
- **Red-to-Green verification**:
  - *Red*: Initial security test run failed (`2 failed`) on `child_process` import found in `server/src/services/codeRunner.ts` and missing `DisabledExecutor`.
  - *Green*: Verified `npm test`, `npm run typecheck`, `npm run build` across server and client after implementation.

### 1.2 Row Level Security Hardening (`supabase/migrations/003_security_hardening.sql`, `supabase/tests/rls_verification.sql`)
- **What changed**:
  - Left `001_initial_schema.sql` untouched and created idempotent migration `003_security_hardening.sql`.
  - Locked `profiles` updates to explicit safe columns (`full_name`, `avatar_url`, `target_role`, `target_companies`, `experience_level`, `onboarding_complete`) via `REVOKE UPDATE` + column-level `GRANT UPDATE` plus a `BEFORE UPDATE` trigger `guard_profile_sensitive_columns()` blocking tampering with `plan`, `stripe_customer_id`, `stripe_subscription_id`, `streak_days`, `last_active_date`, `email`, and `id`.
  - Restricted `sessions`, `session_questions`, `evaluations`, `user_skills`, `leaderboard_weekly`, and `ai_evaluation_logs` to owner `SELECT` only (`service_role` only for writes); replaced `WITH CHECK (true)` on `ai_evaluation_logs` insert with `auth.role() = 'service_role'`.
  - Revoked direct `SELECT` on `public.questions` from `authenticated`/`anon` and exposed `public.questions_public` without `expected_answer`, `model_answer_summary`, or `embedding`.
  - Hardened `SET search_path = public, pg_temp` on `handle_new_user()`, `update_updated_at()`, `refresh_question_avg()`, and `guard_profile_sensitive_columns()`.
- **Why**: Previously any authenticated Supabase user could use PostgREST directly with the anon key + their JWT to upgrade their own `plan`, forge `evaluations.score`, read answer keys, or flood `ai_evaluation_logs`.
- **Red-to-Green verification**:
  - *Red*: `server/tests/rlsMigration.test.ts` failed (`2 failed`) before creating `003_security_hardening.sql` and `supabase/tests/rls_verification.sql`.
  - *Green*: Verified `server/tests/rlsMigration.test.ts` and full test suite pass cleanly (`22/22` passed); `rls_verification.sql` will also execute live in CI ephemeral Postgres in Phase 4.3.

### 1.3 Stripe Checkout & Webhook Hardening (`server/src/routes/stripe.ts`, `supabase/migrations/004_stripe_idempotency.sql`)
- **What changed**:
  - Ignored any client-supplied `priceId` in `/api/stripe/create-checkout`; prices resolve strictly server-side from `STRIPE_PRO_MONTHLY_PRICE_ID` and `STRIPE_PRO_ANNUAL_PRICE_ID` based on `interval`. Added production boot guard `assertStripeBillingConfig()`.
  - Validated `successUrl`/`cancelUrl` against parsed allowed origins from `CORS_ORIGIN`, rejecting foreign redirect origins with `400`.
  - Added race-safe customer creation (single-flight per `userId`, Stripe `idempotencyKey`, conditional `.is("stripe_customer_id", null)` update).
  - Added `public.stripe_events` idempotency deduplication table and `profiles.billing_past_due` flag in `004_stripe_idempotency.sql`.
  - Handled `checkout.session.completed`, `customer.subscription.created/updated/deleted`, `invoice.payment_failed`, and `invoice.paid` (`past_due` keeps `pro` with `billing_past_due = true`; `canceled/unpaid/incomplete_expired` reverts to `free`) and verified customer ID match on `checkout.session.completed`.
- **Why**: Prevent price tampering, open redirects, duplicate Stripe customers on concurrent clicks, replay attacks, and customer-binding spoofing.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/stripe.test.ts` run failed (`4 failed`) on foreign redirect (returned 200), duplicate customers (created 2), bad webhook signature (returned 500), and missing `past_due` grace flag.
  - *Green*: Re-ran full suite, typecheck, and build after implementation; all tests pass cleanly.

### 1.4 Auth & JWT Validation Hardening (`server/src/routes/auth.ts`, `server/src/middleware/authMiddleware.ts`, `server/src/middleware/rateLimiter.ts`, `render.yaml`)
- **What changed**:
  - Replaced unconditional `email_confirm: true` signup with standard Supabase email verification (`signUp`), gating instant dev signup strictly behind `ALLOW_UNVERIFIED_SIGNUP=true` when `NODE_ENV !== "production"`.
  - Added dedicated `signupLimiter` (5/hr/IP), `loginLimiter` (10/15m/IP+email), `refreshLimiter` (30/15m/IP), and `passwordResetLimiter` (5/hr/IP+email) with `app.set("trust proxy", 1)`.
  - Added Cloudflare Turnstile verification hook (`TURNSTILE_ENABLED=true`, `TURNSTILE_SECRET_KEY`), minimum 10-character + common-password denylist enforcement, generic login/signup errors (zero raw Supabase error leaks), plus `/api/auth/forgot-password` and `/api/auth/reset-password`.
  - Hardened JWT validation to verify `iss`, `aud`, and `role = "authenticated"`, reject HS256 tokens unless `SUPABASE_JWT_SECRET` is explicitly configured, shortened auth cache TTL to 60s, enforced token revocation tracking on `/logout`, and replaced `JWT_SECRET` (`generateValue: true`) in `render.yaml` with `SUPABASE_JWT_SECRET` (`sync: false`).
- **Why**: Prevent account enumeration, credential brute force, forged/weak HS256 JWT acceptance, cross-issuer token replay, and unverified account abuse.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/authHardening.test.ts` run failed (`4 failed`): `JWT_SECRET` `generateValue: true` in `render.yaml`, unvalidated `iss`/`aud`/`role`, raw Supabase login errors, and missing login 429 rate limiting.
  - *Green*: Re-ran full test suite, typecheck, and build across server and client cleanly.

### 1.5 Error Handling & Structured Logging (`server/src/lib/logger.ts`, `server/src/middleware/errorHandler.ts`, `server/src/index.ts`)
- **What changed**:
  - Replaced `morgan` and all 15 `console.*` calls in `server/src` with a `pino` JSON logger + `pino-http` with redaction (`authorization`, `cookie`, `password`, `accessToken`, `refreshToken`, `token`, `secret`, `apiKey`, `email`).
  - Added server-generated `crypto.randomUUID()` `requestIdMiddleware` (ignoring client-supplied `x-request-id` headers) returning `X-Request-Id`.
  - Updated `errorHandler` so `statusCode >= 500` always returns `{ error: "Internal server error", requestId }` and never exposes SQL/Supabase messages or `details` to clients.
  - Added `process.on("unhandledRejection")` and `process.on("uncaughtException")` fatal handlers logging to Pino, reporting to Sentry, flushing Sentry, and exiting non-zero.
- **Why**: Prevent stack/schema/secret leakage in 5xx API responses and logs, and ensure corrupted process states terminate cleanly.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/errorLogging.test.ts` run failed (`2 failed`) on remaining `console.*` calls and leaked constraint/table text in 500 responses.
  - *Green*: Verified `tests/errorLogging.test.ts`, full suite (`35/35`), typecheck, and build pass cleanly.

### 1.6 Dependencies, Node 22 LTS Runtime & Hardened PDF Parsing (`server/package.json`, `client/package.json`, `render.yaml`, `.node-version`, `server/src/controllers/resumeController.ts`)
- **What changed**:
  - Upgraded Node runtime target to `22.14.0` / `22.x` in `.node-version`, `render.yaml`, `server/package.json`, and `client/package.json`.
  - Removed unused `pg`, `@types/pg`, `morgan`, `@types/morgan`, and abandoned `pdf-parse` / `@types/pdf-parse` from `server/package.json`.
  - Upgraded `multer`, `ws`, `openai`, `zod` (v4), `react-router-dom` (v7), `axios`, and patched transitive advisories (`proxy-addr`, `body-parser`, `form-data`, `follow-redirects`, `dompurify` override in `client/package.json`).
  - Replaced `pdf-parse` with `unpdf`, added `%PDF-` magic-byte header validation (`hasPdfMagicHeader`), capped extracted pages (20) and text length (24KB), added a 5s parsing timeout, and handled `MulterError` cleanly with HTTP `400`/`413`.
- **Why**: Eliminate critical/high production dependency advisories, standardize on Node 22 LTS, and prevent spoofed/malformed/zip-bomb PDF uploads from crashing or hanging the API.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/dependenciesAndPdf.test.ts` run failed (`2 failed`) on Node 20 engine strings and `500` crash on spoofed HTML `.pdf`.
  - *Green*: `server test` (`37/37`), `typecheck`, `build` pass cleanly; `npm audit --omit=dev` shows `0 critical, 0 high` in both `server/` (`0C/0H/24M`) and `client/` (`0C/0H/0M`).

### 1.7 Strict Zod Config Validation (`server/src/config.ts`, `server/src/index.ts`)
- **What changed**:
  - Replaced loose config reads with Zod-validated `buildConfig` and `validateConfig` in `server/src/config.ts`, invoked on startup in `server/src/index.ts`.
  - Removed localhost/dummy fallbacks (`http://localhost:54321`, `http://localhost:5173`, `"service-role-key"`) outside `development`/`test`.
  - Enforced fail-fast startup in `production` when `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGIN`, an AI provider key (`GEMINI_API_KEY` or `OPENAI_API_KEY`), enabled Stripe billing keys, or enabled Turnstile keys are missing—listing only key names without printing secret values.
- **Why**: Prevent silent production boot with local fallback strings, unauthenticated dummy keys, or disabled AI/billing configuration.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/configValidation.test.ts` run failed (`1 failed`) before `validateConfig` existed.
  - *Green*: Full Phase 1 suite passed (`38/38`), `typecheck` and `build` succeeded in both `server/` and `client/`.

## Phase 2: Correctness and Architecture

### 2.1 Repository Authorization Layer (`server/src/repositories/*`, controllers, `services/ai/evaluator.ts`, `routes/mock.ts`)
- **What changed**:
  - Created ownership-scoped repositories (`sessionRepository.ts`, `evaluationRepository.ts`, `resumeRepository.ts`) where every read/insert/update/delete takes `userId` and enforces ownership inside the Supabase query (`eq("user_id", userId)` or `!inner` `sessions.user_id` join).
  - Refactored `sessionController.ts`, `evaluateController.ts`, `resumeController.ts`, `topicQuestions.ts`, `evaluator.ts`, and `mock.ts` to use repositories instead of raw `supabase.from(...)` calls on owned tables.
  - Fixed `completeSession` to verify `sessions` ownership (`getOwnedSessionQuestionIds` / `findOwnedSession`) BEFORE querying `session_questions` or `evaluations`.
  - Enforced `.eq("is_published", true)` in `getQuestionById` and pre-stream ownership check in `evaluateController` before sending SSE `200` headers.
- **Why**: Prevent cross-user IDOR access across sessions, evaluations, resumes, and mock interviews even when using the backend `service_role` Supabase client.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/authorization.test.ts` run failed (`2 failed`) on raw controller `supabase.from(...)` queries and cross-user routes failing to enforce ownership before reading child tables or returning `404`.
  - *Green*: Verified `tests/authorization.test.ts`, full suite (`40/40`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.2 Session Integrity, Atomic Creation RPC & Idempotent Background Completion (`supabase/migrations/005_session_integrity.sql`, `server/src/jobs/queue.ts`, `server/src/controllers/sessionController.ts`, `server/src/repositories/sessionRepository.ts`, `server/src/services/email/mockReportEmail.ts`)
- **What changed**:
  - Added migration `005_session_integrity.sql` defining atomic `public.create_session_with_questions` RPC (inserts `sessions` and `session_questions` in one transaction), durable `public.jobs` queue table (service-role RLS), and `public.claim_next_job` (`FOR UPDATE SKIP LOCKED`).
  - Updated `createSession` to call `createOwnedSessionWithQuestions` RPC atomically.
  - Hardened `answerSessionQuestion` to reject non-`active` sessions (`409`), reject `questionId` values not belonging to the session (`404`), preserve stored `order_index`, cap answers at 20,000 characters, and server-clamp `timeSpent` (`0..14400`, capped by elapsed time since `started_at`) and `hintsUsed` (`0..10`).
  - Made `completeSession` race-safe and idempotent (`status='active'` conditional update; repeat calls return stored completion state without re-enqueuing jobs), moved mock scorecard generation and Resend report email delivery (with `mock-report:<sessionId>` idempotency key) to the durable `jobs` queue (`server/src/jobs/queue.ts`), tracked `scorecardStatus` in session metadata/response, and added `GET /api/sessions/:id/status`.
- **Why**: Prevent partial orphan sessions, forged/late answers, spoofed time/hint counters, duplicate completion emails, and slow synchronous LLM calls on completion endpoints.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/sessionIntegrity.test.ts` run failed (`4 failed`) on missing migration, non-RPC session creation, accepted foreign questions (`201` instead of `404`), and missing queue worker module.
  - *Green*: Verified `tests/sessionIntegrity.test.ts`, full suite (`44/44`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.3 Mock Interview Server-Side State & Private Questions (`supabase/migrations/006_mock_server_state.sql`, `server/src/routes/mock.ts`, `server/src/lib/pii.ts`, `server/src/repositories/sessionRepository.ts`)
- **What changed**:
  - Added migration `006_mock_server_state.sql` adding `owner_user_id` and `session_id` to `public.questions` plus owner-scoped `public.mock_messages` table with RLS (`SELECT` owner-only; server writes).
  - Updated `POST /api/mock/respond` (`respondSchema` + handler) to ignore client-supplied `transcript`, `role`, `company`, `difficulty`, and `topicFilter` and rebuild prompts strictly from stored `sessions` metadata and `mock_messages` (bounded to last 24 entries / 4,000 chars per entry; answers capped at 10,000 chars).
  - Persisted mock conversations in `mock_messages` and bounded `sessions.metadata.transcript` on `/start` and `/respond`.
  - Inserted generated mock questions with `is_published = false`, `owner_user_id`, and `session_id` so other users cannot list or view them.
  - Added `server/src/lib/pii.ts` (`stripPii`) and redacted candidate filenames, emails, phone numbers, and profile URLs from resume context and generated question text before persistence.
- **Why**: Prevent client-side prompt/persona tampering, transcript inflation, cross-user leakage of generated questions, and resume PII persistence in shared question rows.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/mockServerState.test.ts` run failed (`3 failed`) on missing migration, unignored forged transcript fields, and missing private ownership/PII stripping.
  - *Green*: Verified `tests/mockServerState.test.ts`, full suite (`47/47`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.4 AI Evaluation Quality, Resilience & Prompt Injection Safety (`server/src/lib/resilience.ts`, `server/src/services/ai/*`, `server/src/config.ts`, `server/evals/*`)
- **What changed**:
  - Added `server/src/lib/resilience.ts` (`CircuitBreaker` + `withRetry` with exponential backoff and jitter) and added `AbortSignal.timeout(20000)` + retry + circuit breaker across both Gemini (`gemini.ts`) and OpenAI (`embeddings.ts`, `evaluator.ts`, `mockInterviewer.ts`, `mockScorecard.ts`).
  - Consolidated `generateGeminiText` and `generateGeminiJson` into one core `callGemini` helper in `server/src/services/ai/gemini.ts`.
  - Made all LLM and embedding model names config-driven via `config.ts` (`OPENAI_MODEL`, `OPENAI_SCORECARD_MODEL`, `OPENAI_EMBEDDING_MODEL`, `GEMINI_MODEL`, `GEMINI_SCORECARD_MODEL`), updated the Gemini default from deprecated `gemini-2.5-flash` to `gemini-3.8-flash`, and re-enabled thinking/reasoning on `evaluateWithGemini` (`enableThinking: true`).
  - Isolated `scoreLocally` strictly to `NODE_ENV=test` (throws if called outside test; production returns 503 if no AI key is configured), added `normalizeAndVerifyEvaluation` to recompute `score` from `rubric_breakdown` sum and warn on divergence, and hardened `evaluatorPrompt.ts` against prompt-injection overrides.
  - Added `server/evals/goldenSet.ts` (21 curated poor/ok/excellent samples across 5 question types, including prompt-injection samples) and `server/evals/runEval.ts` (`npm run eval`).
- **Why**: Prevent hung external HTTP calls, transient 429/5xx cascading failures, score manipulation via prompt injection or LLM arithmetic mismatch, deprecated model defaults, and silent fallback scoring in production.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/aiEvaluationSafety.test.ts` run failed (`4 failed`) on hardcoded `"gpt-4o"`, deprecated `gemini-2.5-flash`, missing `AbortSignal.timeout` / `normalizeAndVerifyEvaluation`, and missing `server/evals/`.
  - *Green*: Verified `tests/aiEvaluationSafety.test.ts`, `npm run eval -- --dry-run` (21/21 cases), full suite (`51/51`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.5 Timezone-Aware Streaks & Atomic SQL Updates (`supabase/migrations/007_atomic_streaks_skills.sql`, `server/src/services/ai/evaluator.ts`, `server/src/routes/auth.ts`, `client/src/hooks/useAuth.ts`)
- **What changed**:
  - Added migration `007_atomic_streaks_skills.sql` adding `profiles.timezone` (with `authenticated` update grant while preserving sensitive-column protection), `public.record_user_activity_streak` (`UPDATE ... RETURNING` validating `pg_timezone_names` and computing local calendar dates via `AT TIME ZONE`), and `public.upsert_user_skill_atomic` (`INSERT ... ON CONFLICT DO UPDATE RETURNING` computing SM-2 interval, ease, streak, and weighted mastery atomically in Postgres).
  - Replaced Node read-modify-write loops in `updateUserStreak` and `updateSkillAfterEvaluation` (`evaluator.ts`) with atomic Postgres RPC calls; updated `computeStreakUpdate` with DST-safe IANA timezone calendar formatting.
  - Added IANA timezone validation in `PATCH /api/auth/me` and automatic browser timezone sync in `useAuth.ts`.
- **Why**: Eliminate mid-night timezone drift around UTC offsets (e.g., `Asia/Kolkata`, `America/Los_Angeles`) and prevent lost updates from concurrent evaluations racing on `profiles` or `user_skills`.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/timeConsistency.test.ts` run failed (`3 failed`) on missing migration, UTC-only midnight calculation, and direct Node `user_skills.upsert`.
  - *Green*: Verified `tests/timeConsistency.test.ts`, full suite (`54/54`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.6 Background Worker Entrypoint, Distributed Locking & Spaced Repetition (`server/src/worker.ts`, `server/src/jobs/*`, `supabase/migrations/008_spaced_repetition_and_locks.sql`, `render.yaml`, `client/src/pages/{Settings,Dashboard}.tsx`)
- **What changed**:
  - Created standalone background entrypoint `server/src/worker.ts` (and `"worker"` script in `server/package.json` + second `type: worker` service in `render.yaml`) and removed all background schedulers (`startSpacedRepetitionScheduler`, `startAnnualQuestionRefreshScheduler`, `startSessionQueueWorkerLoop`) from `server/src/index.ts`.
  - Added distributed locking (`server/src/jobs/distributedLock.ts`) supporting Redis `SET ... PX ... NX` with Lua compare-and-del unlock and Postgres `public.worker_locks` lease fallback (`try_acquire_worker_lease` / `release_worker_lease` in `008_spaced_repetition_and_locks.sql`).
  - Removed immediate on-boot execution from `annualQuestionRefresh.ts`; it now runs strictly on its daily interval under the distributed lock. Updated `render.yaml` `GEMINI_MODEL` to `gemini-3.8-flash`.
  - Implemented real spaced-repetition reminders: added `spaced_repetition_reminders_enabled` (opt-in) and `public.notifications` table, updated `spacedRepetition.ts` to create in-app notifications and send Resend reminder emails (20h cooldown, opt-in only), exposed `/api/analytics/due-reviews` + `/due-reviews/read`, added opt-in control in `Settings.tsx`, and added a due-review refresher prompt in `Dashboard.tsx`.
- **Why**: Prevent duplicate scheduled work across horizontally scaled API instances, stop expensive annual question generation on every server restart, and turn spaced repetition into an opt-in end-to-end reminder feature.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/backgroundWorker.test.ts` run failed (`3 failed`) on schedulers still inside `index.ts`, missing `worker.ts`/`distributedLock.ts`/`render.yaml` worker service, and annual refresh firing on boot.
  - *Green*: Verified `tests/backgroundWorker.test.ts`, full suite (`57/57`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.7 Resume Extraction, Deletion, Export, Consent & Log Retention (`server/src/lib/{rubric,skillExtractor}.ts`, `server/src/controllers/resumeController.ts`, `server/src/routes/{resume,auth}.ts`, `server/src/jobs/aiLogRetention.ts`, `client/src/pages/{Dashboard,MockInterview}.tsx`)
- **What changed**:
  - Replaced substring skill checks with strict word-boundary + alias matching (`server/src/lib/skillExtractor.ts`), eliminating false matches (`google` vs `go`, `javascript` vs `java`, `mysql` vs `sql`).
  - Deleted dead `generateResumeQuestions` code in `resumeController.ts` and centralized duplicated `rubric` constants across `resumeController.ts`, `mock.ts`, `questionRefresh.ts`, and `topicQuestions.ts` into `server/src/lib/rubric.ts`.
  - Added `DELETE /api/resume/:id` (deletes Postgres row + Supabase Storage object), `GET /api/auth/me/export` (JSON data export), and `DELETE /api/auth/me` (cascades storage cleanup, cancels Stripe subscription & deletes customer, deletes Supabase Auth user).
  - Hardened `ai_evaluation_logs` retention (`evaluator.ts` hashes answers with SHA-256 + length unless `LOG_FULL_EVAL_ANSWER_TEXT=true`; added daily `aiLogRetention.ts` 30-day purge job in `worker.ts`).
  - Enforced explicit third-party AI processing consent on resume upload in backend (`aiConsent` validation) and added explicit consent text + checkboxes in `Dashboard.tsx` and `MockInterview.tsx`.
- **Why**: Prevent corrupted skill profiles, close GDPR/CCPA data deletion and export gaps, stop indefinite retention of raw candidate answers, and obtain informed AI-processing consent on resume uploads.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/resumePrivacyGovernance.test.ts` run failed (`3 failed`) on missing `skillExtractor.ts`/`rubric.ts`, dead `generateResumeQuestions`, duplicated rubrics, missing delete/export/purge endpoints, and missing upload consent UI.
  - *Green*: Verified `tests/resumePrivacyGovernance.test.ts`, full suite (`60/60`), `typecheck`, and `build` succeed in both `server/` and `client/`.

### 2.8 Plan Entitlements & Usage Counters (`supabase/migrations/009_entitlements_usage_counters.sql`, `server/src/services/entitlements.ts`, routes & controllers)
- **What changed**:
  - Added migration `009_entitlements_usage_counters.sql` creating `public.usage_counters` (owner `SELECT`-only, server writes) and atomic `public.consume_usage_quota(p_user_id, p_metric, p_period_key, p_limit)` Postgres RPC.
  - Created `server/src/services/entitlements.ts` defining central plan entitlements (`free`: 5 evals/day, 1 mock/month, 1 resume, no premium questions; `pro`: 200 evals/day, 50 mocks/month, 20 resumes, premium access).
  - Enforced server-side quotas and premium access in `evaluateController.ts` (`POST /api/evaluate`), `sessionController.ts` (`POST /api/sessions`), `mock.ts` (`POST /api/mock/start`), `resumeController.ts` (`POST /api/resume/upload`), and `questions.ts` (`GET /api/questions/:id` + stripping `expected_answer`, `model_answer_summary`, and `embedding` for Free tier), returning `402` on Free plan gates and `429` on Pro safety caps.
  - Exposed live usage and entitlement limits in `GET /api/auth/me`.
- **Why**: Close client-only billing bypasses and ensure tier limits, upgrades, and downgrades take effect immediately server-side.
- **Red-to-Green verification**:
  - *Red*: Initial `tests/entitlements.test.ts` run failed (`2 failed`) on missing migration/module and unblocked 6th Free evaluation (`200` instead of `402`).
  - *Green*: Verified `tests/entitlements.test.ts`, full suite (`62/62`), `typecheck`, and `build` succeed in both `server/` and `client/`.

## Phase 3: Frontend Hardening & Architecture

### 3.1 Route Code Splitting, Chunking & Self-Hosted Monaco (`client/vite.config.ts`, `client/src/App.tsx`, `client/src/components/session/MonacoCodeEditor.tsx`, `client/src/components/session/AnswerEditor.tsx`)
- **What changed**:
  - Added route-level `React.lazy` + `Suspense` splitting for all 16 pages in `client/src/App.tsx`.
  - Configured `manualChunks` in `client/vite.config.ts` (`react`, `recharts`, `monaco`, `framer-motion`).
  - Installed `monaco-editor` directly, created self-hosted `MonacoCodeEditor.tsx` with local Vite `?worker` loaders and `loader.config({ monaco })` (removing the external jsDelivr CDN loader), and lazy-loaded it inside `AnswerEditor.tsx` only for `mode === "code"`.
  - Added Vitest + React Testing Library + jsdom + MSW test harness in `client/`.
- **Why**: Cut initial JS payload well below 300 KB gzipped (from 385.13 KB gz single bundle to 104.50 KB gz entry + 59.22 KB gz `react` chunk = 163.72 KB gz), eliminate third-party CDN reliance for Monaco, and avoid downloading IDE/chart assets on unrelated routes.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/performanceSplit.test.ts` run failed (`3 failed`) on missing `manualChunks`, eager route imports, and direct `@monaco-editor/react` import in `AnswerEditor.tsx`.
  - *Green*: Verified `client test` (`3/3`), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.2 Direct Supabase PKCE Auth & Single Session Source of Truth (`client/src/lib/supabase.ts`, `client/src/hooks/useAuth.ts`, `client/src/services/api.ts`)
- **What changed**:
  - Switched `supabase.ts` auth configuration from `implicit` to `pkce`.
  - Updated `useAuth.ts` to call `supabase.auth.signInWithPassword` and `supabase.auth.signUp` directly so passwords are sent only to Supabase Auth and no longer transit our Node API.
  - Simplified `services/api.ts` to read access tokens directly from `supabase.auth.getSession()` and refresh via `supabase.auth.refreshSession()`, removing the duplicate `/api/auth/refresh` fallback and manual storage cleanup while leaving Zustand (`authStore.ts`) as derived client state.
- **Why**: Eliminate duplicate token-refresh race conditions and remove plaintext password transit through the Express API.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/authSimplification.test.ts` run failed (`3 failed`) on `flowType: "implicit"`, `/api/auth/login` + `/api/auth/signup` password proxy calls, and `/api/auth/refresh` duplication.
  - *Green*: Verified `client test` (`6/6`), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.3 Responsive Mobile Support & Non-Blocking Desktop Banner (`client/src/App.tsx`, `client/src/components/layout/DesktopRecommendedBanner.tsx`, `AnswerEditor.tsx`, `MockInterview.tsx`, `QuestionBank.tsx`)
- **What changed**:
  - Removed `MobileBlockGate.tsx` and its hard block in `App.tsx`, allowing mobile browsers to navigate and run practice questions normally.
  - Added dismissible `DesktopRecommendedBanner.tsx` inside `AnswerEditor.tsx` (`mode="code"`) and `MockInterview.tsx` (`stage="active"`) so mobile users see a helpful hint without blocking access.
  - Tightened responsive table visibility in `QuestionBank.tsx` for narrow mobile viewports.
- **Why**: Stop rejecting legitimate mobile users while preserving clear guidance for desktop-intensive IDE and split-screen mock views.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/mobileResponsive.test.tsx` run failed (`2 failed`) on presence of `MobileBlockGate` and `mobile-blocked-screen` at 375px iPhone viewport.
  - *Green*: Verified `client test` (`8/8`), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.4 Decompose `MockInterview.tsx` & `QuestionBank.tsx` (`client/src/hooks/*`, `client/src/components/{mock,questions}/*`)
- **What changed**:
  - Decomposed `MockInterview.tsx` (from 1,004 lines) into `useZaraSpeech.ts`, `useMockFocusEvents.ts`, `useMockInterviewSession.ts`, `MockConnecting.tsx`, `MockLobby.tsx`, `MockStudio.tsx`, and a slim 79-line orchestrator page.
  - Decomposed `QuestionBank.tsx` (from 576 lines) into `useQuestionBank.ts`, `QuestionFiltersBar.tsx`, `QuestionTable.tsx`, `QuestionDetailModal.tsx`, and a slim 78-line page component.
  - Kept every file strictly under 300 lines with zero behavioral regressions.
- **Why**: Improve maintainability, isolate state hooks from presentational views, and enable targeted component unit tests.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/decomposedComponents.test.tsx` run failed on 1,005-line `MockInterview.tsx` and missing extracted hooks/components.
  - *Green*: Verified `client test` (`11/11`), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.5 Informational Focus Tracking & Non-Blocking Clipboard (`client/src/hooks/useMockFocusEvents.ts`, `MockStudio.tsx`, `MockLobby.tsx`, `Landing.tsx`, `SessionResults.tsx`)
- **What changed**:
  - Removed all `paste`, `contextmenu`, and keyboard-shortcut (`Ctrl/Cmd+V/X/A`) `event.preventDefault()` blocking from `useMockFocusEvents.ts`; retained lightweight informational tab-switch, window blur, and fullscreen-exit logging.
  - Renamed UI/report copy from "Proctored / Proctoring Log / Integrity" to "Focus Tracking" and explicitly clarified that tracking is informational only.
- **Why**: Avoid breaking user accessibility/clipboard workflows while keeping self-review focus visibility.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/focusTracking.test.tsx` run failed (`3 failed`) on `"proctor"` UI strings, `"Focus Tracking"` heading absence, and prevented `paste`/`contextmenu` events.
  - *Green*: Verified `client test` (`14/14`), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.6 Accessibility Compliance (`Modal.tsx`, `TimerBar.tsx`, `Navbar.tsx`, `Login.tsx`, `Signup.tsx`, `index.css`, `eslint.config.js`)
- **What changed**:
  - Configured `eslint` + `eslint-plugin-jsx-a11y` in `client/eslint.config.js` (`lint` script in `client/package.json`) enforcing label/ARIA rules across `client/src/`.
  - Hardened `Modal.tsx` with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape`-to-close, Tab/Shift+Tab focus trapping, and focus restoration upon close.
  - Added `aria-live="polite"` status reporting and accessible `role="progressbar"` / `role="timer"` semantics to `TimerBar.tsx`, `aria-live="polite"` options on `react-hot-toast` `<Toaster>` in `main.tsx`, and `aria-expanded` on mobile navigation toggle in `Navbar.tsx`.
  - Added `@media (prefers-reduced-motion: reduce)` rules in `client/src/index.css` and fixed low-contrast `text-slate-400` separator labels in `Login.tsx` and `Signup.tsx` to meet >= 4.5:1 WCAG AA contrast.
  - Added `@axe-core/playwright` browser suite in `client/tests/e2e/a11y.spec.ts` alongside `src/tests/accessibility.test.tsx`.
- **Why**: Ensure keyboard navigation, screen reader announcements, reduced-motion respect, and WCAG 2 AA color contrast across main pages.
- **Red-to-Green verification**:
  - *Red*: Initial `accessibility.test.tsx` failed (`2/2`) on missing dialog/focus-trap/live-region semantics; initial `eslint src` failed on `jsx-a11y/aria-role`; initial `@axe-core/playwright` run failed (`2/4` failed on `/login` and `/signup` with `2.56:1` color contrast).
  - *Green*: Verified `client lint` (0 errors), `client test` (`16/16`), `playwright test tests/e2e/a11y.spec.ts` (`4/4` passed, zero critical/serious violations), `client typecheck`, `client build`, and `server` suite (`62/62`).

### 3.7 Error/Empty/Loading States & Sentry ErrorBoundary (`@sentry/react`, `AppErrorBoundary.tsx`, `QueryErrorBanner.tsx`, `vite.config.ts`)
- **What changed**:
  - Installed `@sentry/react`, added `client/src/lib/sentry.ts` (conditional initialization via `VITE_SENTRY_DSN`), extracted `AppErrorBoundary.tsx` (calling `Sentry.captureException`), wired it in `client/src/main.tsx`, and enabled `build.sourcemap = "hidden"` in `client/vite.config.ts`.
  - Created reusable `QueryErrorBanner.tsx` (`role="alert"` + Retry button) and added explicit error/empty states to `QuestionBank.tsx`, `Session.tsx`, `SessionResults.tsx`, `Analytics.tsx`, `Dashboard.tsx`, and `Leaderboard.tsx`.
- **Why**: Prevent silent blank/empty fallbacks when API requests fail and capture client runtime crashes in Sentry with hidden source maps.
- **Red-to-Green verification**:
  - *Red*: Initial `src/tests/errorStatesAndSentry.test.tsx` run failed on missing `AppErrorBoundary.tsx` and missing query error states in data-fetching pages.
  - *Green*: Verified `client lint`, `client test` (`19/19`), `client typecheck`, `client build` (`.js.map` files emitted), and `server` suite (`62/62`).

### 3.8 Frontend Integration Tests with Vitest + RTL + MSW (`client/src/tests/appFlows.test.tsx`)
- **What changed**:
  - Added MSW (`msw/node`) HTTP mocking suite covering Login + Supabase direct auth + `/api/auth/me` sync, Signup password policy validation, Session question rendering + answer submission + AI evaluation + session completion, and SessionResults scorecard + comparison accordion rendering.
- **Why**: Verify end-to-end client user journeys deterministically against mocked network boundaries.
- **Red-to-Green verification**:
  - *Red*: Initial run failed (`2/4` failed) due to asserting expected button copy vs actual UI controls (`Log in`, `Submit for grading`, `Finish session`), corrected against rendered components.
  - *Green*: Verified `client lint`, `client test` (`23/23` across 8 suites), `playwright test tests/e2e/a11y.spec.ts` (`4/4`), `client typecheck`, `client build`, and `server` suite (`62/62`).

---

## Phase 4 — Operations & Developer Experience

### 4.1 Project Documentation & Environment Templates (`README.md`, `client/.env.example`, `server/.env.example`)
- **What changed**:
  - Authored `README.md` with Mermaid system architecture diagram, local setup steps, complete client/server environment tables, npm script reference, security model overview, Render deployment guide, and operations runbook.
  - Added placeholder-only `client/.env.example` and `server/.env.example`.
- **Why**: Document all configuration contracts, deployment topology, and incident procedures without leaking secrets.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/docsAndEnvExample.test.ts` failed (`2/2`) because `README.md` and `.env.example` files were missing.
  - *Green*: Verified `server test` (`64/64`), `client lint`, `client test` (`23/23`), and typechecks across both packages.

### 4.2 ESLint, Prettier, Husky, lint-staged & EditorConfig (`eslint.config.js`, `.prettierrc`, `.editorconfig`, `.husky/pre-commit`, `package.json`)
- **What changed**:
  - Enabled strict `typescript-eslint` with `@typescript-eslint/no-explicit-any: "error"`, `@typescript-eslint/no-floating-promises: "error"`, and `@typescript-eslint/no-unused-vars` across both `server/eslint.config.js` and `client/eslint.config.js`.
  - Fixed all reported errors: eliminated 6 `any` casts in `server/src/services/email/mockReportEmail.ts`, switched `profileError` to `const` in `authMiddleware.ts`, and handled all floating promises (`navigate`, `invalidateQueries`) and unused imports across `client/src/`.
  - Added root `package.json`, `.editorconfig`, `.prettierrc`, `.prettierignore`, and `.husky/pre-commit` (`lint-staged`).
- **Why**: Enforce strict type/promise safety and consistent formatting before commits and in CI.
- **Red-to-Green verification**:
  - *Red*: Initial strict lint runs failed with 7 errors in `server` (`mockReportEmail.ts`, `authMiddleware.ts`) and 14 errors in `client` (`App.tsx`, `useAuth.ts`, `useEvaluate.ts`, `useMockInterviewSession.ts`, `useSession.ts`, `AuthCallback.tsx`, `Dashboard.tsx`, `Pricing.tsx`, `Session.tsx`).
  - *Green*: Verified `server lint` (0 errors), `client lint` (0 errors), `server test` (`64/64`), `client test` (`23/23`), typechecks, and production builds.

### 4.3 GitHub Actions CI & Ephemeral Postgres Migration Check (`.github/workflows/ci.yml`, `supabase/tests/ci_bootstrap.sql`)
- **What changed**:
  - Added `.github/workflows/ci.yml` running cached Node 22 installs, `npm audit --omit=dev --audit-level=high`, ESLint, `tsc --noEmit`, Vitest suites, production builds, `pgvector/pgvector:pg16` ephemeral Postgres migration verification (`001`..`009` + `rls_verification.sql`), and Playwright E2E/axe checks on PRs.
  - Added `supabase/tests/ci_bootstrap.sql` shimming `auth`/`storage` schemas, roles (`anon`, `authenticated`, `service_role`), and `supabase_realtime` publication for vanilla Postgres CI runs.
  - Updated `client/playwright.config.ts` webServer command for Linux/Windows parity and extracted `useMockLobbyConfig.ts` to keep `useMockInterviewSession.ts` well under 300 lines after Prettier wrapping.
- **Why**: Prevent regressions across security, SQL RLS rules, dependencies, types, and UI behavior from merging.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/ciWorkflow.test.ts` failed (`2/2`) on missing `.github/workflows/ci.yml` and `ci_bootstrap.sql`; `decomposedComponents.test.tsx` also caught Prettier pushing `useMockInterviewSession.ts` to 301 lines.
  - *Green*: Verified `server lint`, `server test` (`66/66`), `client lint`, `client test` (`23/23`), typechecks, and production builds.

### 4.4 Containerization & Local Stack (`server/Dockerfile`, `server/Dockerfile.worker`, `docker-compose.yml`)
- **What changed**:
  - Added multi-stage non-root Node 22 Dockerfiles (`server/Dockerfile` for the API and `server/Dockerfile.worker` for the worker) with `npm ci --omit=dev`, `USER node`, and `HEALTHCHECK` instructions plus `server/.dockerignore`.
  - Added root `docker-compose.yml` orchestrating `postgres` (`pgvector/pgvector:pg16` with `ci_bootstrap.sql` init), `redis` (`redis:7-alpine`), `api`, and `worker` with healthchecks and startup ordering.
- **Why**: Enable reproducible containerized builds with least-privilege runtime users and full local infrastructure orchestration.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/dockerConfig.test.ts` failed (`2/2`) due to missing Dockerfiles and `docker-compose.yml`.
  - *Green*: Verified `server lint`, `server test` (`68/68`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.5 Health, Readiness Probes & Graceful Shutdown (`app.ts`, `index.ts`, `worker.ts`, `lib/lifecycle.ts`)
- **What changed**:
  - Extracted Express application wiring into `server/src/app.ts` (`createApp`) and added `/ready` alongside `/health` using `checkReadiness` (verifying Supabase DB connectivity and Redis `PING` when configured, returning `200` when ready and `503` on failure).
  - Implemented `createGracefulShutdown` in `server/src/lib/lifecycle.ts` with HTTP server draining (`server.close`), Redis `quit()`/`disconnect()` cleanup (`closeRedis` in `cache.ts`), Sentry flush (`Sentry.flush(2000)`), and a hard 10-second timeout wired to `SIGTERM`/`SIGINT` in both `index.ts` and `worker.ts`.
- **Why**: Support zero-downtime rolling deployments and container orchestration probes without dropping active requests or leaking connections.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/healthAndShutdown.test.ts` failed (`2/2`) due to missing `app.ts` and `lifecycle.ts`.
  - *Green*: Verified `server lint`, `server test` (`70/70`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.6 Observability, Prometheus `/metrics` & Per-User Token Tracking (`lib/metrics.ts`, `logger.ts`, `app.ts`, `010_token_usage_tracking.sql`)
- **What changed**:
  - Added Prometheus exposition endpoint `/metrics` protected behind `Authorization: Bearer <METRICS_TOKEN>` (`timingSafeEqual`, or localhost-only in dev/test when unset) tracking AI provider request counts, error rates, latency histograms (`interviewgpt_ai_latency_ms`), token usage (`interviewgpt_ai_tokens_total`), rate-limit hits (`interviewgpt_rate_limit_hits_total`), and background job queue depth (`interviewgpt_jobs_queue_depth`).
  - Attached request-scoped Pino child loggers (`req.log = logger.child({ requestId })`) in `requestIdMiddleware`, enabled Sentry tracing (`tracesSampleRate: 0.1` + `Sentry.setupExpressErrorHandler`), and wired AI latency/error/token instrumentation into `gemini.ts`, `embeddings.ts`, and `evaluator.ts`.
  - Added `010_token_usage_tracking.sql` (`record_user_token_usage` RPC) and `recordUserTokenUsage` in `entitlements.ts` to record cumulative token cost per user in `usage_counters`.
- **Why**: Provide production visibility into AI reliability/latency/cost and protect operational telemetry from unauthenticated scraping.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/observability.test.ts` failed (`2/2`) on missing `/src/lib/metrics` and missing `req.log` child bindings.
  - *Green*: Verified `server lint`, `server test` (`72/72`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.7 API Versioning & OpenAPI Documentation (`/api/v1`, `/api/docs`, `docs/openapi.ts`)
- **What changed**:
  - Mounted all API routes under `/api/v1` via `createApiV1Router()` while preserving `/api` as a backwards-compatible alias (including raw-body Stripe webhooks at `/api/v1/stripe/webhook` and `/api/stripe/webhook`).
  - Installed `@asteasolutions/zod-to-openapi` (Zod 4 compatible) and created `server/src/docs/openapi.ts` generating an OpenAPI 3.1 document served at `/api/docs/openapi.json` and `/api/docs` HTML overview.
  - Gated `/api/docs*` to return `404` when `NODE_ENV=production` unless `ENABLE_API_DOCS=true`.
- **Why**: Enable non-breaking API evolution under `/api/v1` and maintain machine-readable API contracts without leaking schemas in locked-down production environments.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/apiVersioningAndDocs.test.ts` failed (`2/2`) with `404` on `/api/v1/code/languages` and `/api/docs/openapi.json`.
  - *Green*: Verified `server lint`, `server test` (`74/74`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.8 Security Headers, CSP, Compression, Body Size Limits & Global Rate Limiter (`app.ts`, `rateLimiter.ts`, `client/public/_headers`, `render.yaml`)
- **What changed**:
  - Tightened Helmet with explicit CSP, HSTS (`maxAge: 31536000; includeSubDomains; preload`), `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(self), geolocation=(), payment=()`.
  - Added static host security headers (`Content-Security-Policy` allowing Monaco workers & Supabase/Stripe/Sentry origins, HSTS, Referrer-Policy, Permissions-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`) in `client/public/_headers` and `render.yaml`.
  - Added `compression` middleware (bypassing SSE streams), tightened per-route `express.json` payload size limits (`32kb` auth/evaluate/questions/analytics, `64kb` stripe/voice, `100kb` code, `128kb` mock, `256kb` sessions), and mounted `globalApiLimiter` (`300 req/min/IP`) across `/api` and `/api/v1`.
- **Why**: Harden transport/XSS/clickjacking posture, reduce response bandwidth, and stop oversized payload DoS or unauthenticated flooding early.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/securityHeadersAndLimits.test.ts` failed (`3/3`) on `no-referrer` header, missing 413 on 40 KB auth payload, and missing `client/public/_headers`.
  - *Green*: Verified `server lint`, `server test` (`77/77`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.9 Production Render Blueprint, Staging Config & Supabase PITR Docs (`render.yaml`, `render.staging.yaml`, `README.md`)
- **What changed**:
  - Upgraded `render.yaml` API and worker services from `plan: free` to `plan: starter` (eliminating cold starts), switched health checks to `/ready`, enabled Render automatic preview environments (`previews.generation: automatic`), and added missing env keys (`STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`, `METRICS_TOKEN`, `SENTRY_DSN`, `ENABLE_API_DOCS`, `CODE_EXEC_PROVIDER`, `VITE_SENTRY_DSN`).
  - Created `render.staging.yaml` for isolated staging deployments.
  - Documented Supabase Pro daily backups, Point-in-Time Recovery (PITR), pre-migration snapshots, and monthly staging restore drills in `README.md`.
- **Why**: Remove free-tier cold starts, isolate staging/preview environments, and establish documented database recovery procedures.
- **Red-to-Green verification**:
  - *Red*: Initial `server/tests/renderDeploymentConfig.test.ts` failed (`2/2`) on `plan: free`, missing `render.staging.yaml`, missing env vars, and missing PITR drill documentation.
  - *Green*: Verified `server lint`, `server test` (`79/79`), `server typecheck`, `server build`, `client lint`, `client test` (`23/23`), and `client typecheck`.

### 4.10 Legal/Compliance Pages, Consent Banner & AI Processing Notice (`Terms.tsx`, `Privacy.tsx`, `Refund.tsx`, `ConsentBanner.tsx`)
- **What changed**:
  - Added `/terms`, `/privacy`, and `/refund` lazy-loaded compliance routes using shared `LegalDocument.tsx` with fillable operator placeholders (`[COMPANY LEGAL NAME]`, `[SUPPORT EMAIL]`, `[EFFECTIVE DATE]`, `[JURISDICTION]`) and explicit third-party AI data-processing disclosures (Google Gemini / OpenAI API transmission, PII stripping, SHA-256 log hashing, 30-day retention, export/deletion rights).
  - Added accessible `ConsentBanner.tsx` storing `"essential"` vs `"all"` telemetry preferences in `localStorage` and updated `sentry.ts` to skip browser telemetry initialization when `"essential"` is chosen.
  - Linked legal pages from `Landing.tsx` footer and `Signup.tsx`.
- **Why**: Satisfy privacy transparency, AI subprocessor disclosure, refund terms, and consent controls prior to production launch.
- **Red-to-Green verification**:
  - *Red*: Initial `client/src/tests/legalAndConsent.test.tsx` failed on missing `Terms.tsx`, `Privacy.tsx`, `Refund.tsx`, and `ConsentBanner.tsx`.
  - *Green*: Verified `server lint`, `server test` (`79/79`), `server typecheck`, `server build`, `client lint`, `client test` (`25/25`), `client typecheck`, `client build`, and `@axe-core/playwright` (`7/7` routes).

---

## Phase 5 — Independent Adversarial Review, Fixes & Mandatory Verification

### 5.1 Security Fixes Uncovered During Independent Review (`server/src/{lib/questionSanitizer.ts,controllers/{resumeController,sessionController}.ts,routes/{mock,questions}.ts,services/supabase/questions.ts}`)
- **What changed**:
  - **Fixed PostgREST filter injection** (`server/src/services/supabase/questions.ts`): sanitized `filters.search` by stripping `[,()*%\\]` characters before interpolating into `.or(...)` so crafted search queries cannot inject PostgREST logical operators or wildcard filters.
  - **Closed answer-key (`expected_answer`, `model_answer_summary`) and `embedding` leaks** (`server/src/lib/questionSanitizer.ts`, `server/src/controllers/sessionController.ts`, `server/src/routes/questions.ts`, `server/src/routes/mock.ts`): stripped answer keys and embeddings from active sessions (`createSession`, `getSession`), `GET /api/questions/review`, Free-tier `getSessionResults` (exposed only after `status === "completed"` AND Pro plan), `POST /api/mock/start` (`firstQuestion`/`sessionQuestion`), and `GET /api/mock/:id/report`.
  - **Added zip-bomb PDF short-circuit check** (`server/src/controllers/resumeController.ts`): added explicit page-count check (`if (pdf.numPages > 20)`) **before** calling `extractText` to prevent excessive heap allocation on sparse/bomb PDFs.
- **Why**: Closed defense-in-depth gaps found while writing adversarial security regression tests in Phase 5B.

### 5.2 Account Privacy UI Controls & Dashboard Crash Guard (`client/src/pages/{Dashboard,Settings}.tsx`)
- **What changed**:
  - Wired **Delete selected resume** (`resumesService.remove`) in `Dashboard.tsx` and added optional chaining (`dueSkills?.length`) on `dueReviewsQuery.data?.dueSkills?.length` so empty/partial responses cannot trigger the React error boundary.
  - Wired **Export my data** (`GET /api/auth/me/export`) and **Delete account** with an accessible confirmation `Modal` (`DELETE /api/auth/me`) in `Settings.tsx`.
- **Why**: Exposed backend GDPR/CCPA export, resume deletion, and account deletion endpoints through the UI (verified in Playwright E2E) and prevented a null-dereference error caught during E2E testing.

### 5.3 Permanent Security Regression Suite, Coverage Expansion, Playwright E2E & Load/Soak Harness
- **What changed**:
  - Added `server/tests/security/securityRegression.test.ts` (blocking plan elevation, score forging, `expected_answer` leakage, Stripe tampering/replay/foreign redirects, disabled host code execution & `child_process` absence, rate limits, sanitized 5xx errors, prompt injection score pinning, and malformed/oversized/non-PDF/zip-bomb payloads) and `server/tests/security/idorMatrix.test.ts` (programmatic router inspection asserting User B gets `404/403` on every route accepting `:id` or body resource IDs).
  - Added `server/vitest.config.ts`, `server/tests/coverageExpansion.test.ts`, `server/tests/middlewareAndServicesCoverage.test.ts`, and `client/src/tests/pagesCoverage.test.tsx`.
  - Added `client/tests/e2e/userFlows.spec.ts` covering all 5 required E2E journeys alongside `a11y.spec.ts`.
  - Added `server/tests/load/loadSoak.ts` (autocannon 50-concurrent-user soak harness across `/api/v1/auth/me`, `/api/v1/questions`, and 2s-mocked `/api/v1/evaluate`).
  - Generated `REVIEW_REPORT.md` with full verification tables, coverage metrics, `npm audit --omit=dev` results, load-test results, resolved defects, severity-ranked remaining risks, and pre-launch checklist.
- **Verification summary**: Full gate results, coverage percentages, audit outputs, and 10-minute load-soak measurements are recorded verbatim in `REVIEW_REPORT.md`.

---

## Production Review Findings (`fix/review-findings`)

### Section A — Critical / High Fixes
- **A1 Evaluator strict rubric bounds (`evaluator.ts`, `013_quota_refund.sql`)**: Removed `scale = 100 / rawSum` normalization; derived criterion limits dynamically from `question.rubric.criteria` (default `40/25/20/15`), failed invalid responses after retry (`503`), and refunded evaluation quota atomically. Verified via `server/tests/evaluatorBounds.test.ts` (Red `3/3` failed -> Green `3/3` passed).
- **A2 Role-aware lazy config validation (`config.ts`, `index.ts`, `worker.ts`, `render*.yaml`)**: Decoupled `worker` config validation (`role: "worker"`) from `CORS_ORIGIN`/`STRIPE_*` API-only keys, removed import-time side effects, and ensured both `render.yaml` and `render.staging.yaml` supply all worker AI/email/Sentry keys. Verified via `server/tests/configValidation.test.ts`.
- **A3 Two-phase idempotent Stripe webhooks (`routes/stripe.ts`, `014_stripe_webhook_safety.sql`)**: Switched webhook handling to `processing -> processed` (deleting row on failure + throwing 500 on DB errors so Stripe retries), verified subscription ownership & `event.created` ordering via `last_stripe_event_at`, and returned `409` on duplicate `/create-checkout` for active Pro subscribers. Verified via `server/tests/stripe.test.ts`.
- **A4 Stale job reclaim, backoff, failed UI & retry (`jobs/queue.ts`, `sessionController.ts`, `015_job_reclaim.sql`, `SessionResults.tsx`)**: Reclaimed `processing` jobs locked > 10 minutes, added jittered exponential backoff (`min(5m, 2^attempts * 15s) + rand(0..5s)`), marked exhausted mock sessions `scorecardStatus="failed"`, added `POST /api/v1/sessions/:id/scorecard/retry`, and wired client Retry UI. Verified via `server/tests/jobReclaimAndRetry.test.ts`, `supabase/tests/job_reclaim_verification.sql`, and `client/src/tests/appFlows.test.tsx`.
- **A5 Async resumable account deletion (`jobs/accountDeletion.ts`, `routes/auth.ts`, `authMiddleware.ts`, `016_account_deletion_cascade.sql`, `Settings.tsx`)**: Replaced unsafe inline deletes with durable ordered `account_deletion` worker job checking every Stripe/Storage/DB error, blocking logins once `deletion_requested_at` is set, and confirming storage folder emptiness before `auth.admin.deleteUser`. Verified via `server/tests/accountDeletion.test.ts` and `supabase/tests/account_deletion_coverage.sql`.

### Section B — Medium Fixes
- **B1 Decoupled health/readiness (`render*.yaml`, `lib/lifecycle.ts`)**: Switched Render `healthCheckPath` to `/health` and made `/ready` report optional Redis failure as `"degraded"` (`200`) while failing `503` on DB/schema errors. Verified via `server/tests/healthAndShutdown.test.ts`.
- **B2 Distributed token revocation & cache invalidation (`authMiddleware.ts`, `redis/cache.ts`)**: Backed `revokedTokens` with Redis TTL and published cache-eviction messages across API instances via `createAuthStateManager` (`authDistributedCache.test.ts`).
- **B3 UTC quota rollover & timezone rate limit (`services/entitlements.ts`, `rateLimiter.ts`, `routes/auth.ts`)**: Keyed daily/monthly usage quotas on UTC (`dailyPeriodKey`/`monthlyPeriodKey`) and rate-limited `PATCH /me` timezone updates to 3/24h (`entitlements.test.ts`).
- **B4 Atomic Redis Lua rate limiter (`middleware/rateLimiter.ts`)**: Replaced multi-command pipeline with a single atomic Lua `INCR`/`PEXPIRE`/`PTTL` script in `HybridWindowStore` and documented per-instance fallback (`rateLimiterAtomic.test.ts`).
- **B5 DB-level premium exclusion (`017_questions_public_free_only.sql`, `lib/questionSanitizer.ts`)**: Excluded `is_premium = true` rows from `public.questions_public` and scrubbed premium `body`/`hint` for Free API listings (`rlsMigration.test.ts`, `entitlements.test.ts`, `rls_verification.sql`).
- **B6 Production dependency upgrades (`server/package.json`)**: Upgraded `@sentry/node` to v11 and `express` to v5 (`@types/express` v5), adapted `idorMatrix.test.ts` to Express 5 `layer.rawPath`, and reduced `npm audit --omit=dev` to **0** advisories in both `server/` and `client/` (`dependenciesAndPdf.test.ts`).
- **B7 Supabase CLI & schema self-check (`supabase/config.toml`, `018_schema_self_check.sql`, `schemaCheck.ts`, `app.ts`, `index.ts`, `worker.ts`)**: Added `supabase/config.toml`, fail-fast startup self-check, and `/ready` drift detection (`schemaCheck.test.ts`).
- **B8 Disabled code UI gating (`AnswerEditor.tsx`, `Session.tsx`, `Landing.tsx`)**: Hid `Run Code`, console runner panel, and sandbox execution marketing when `/code/languages` reports no active sandbox (`answerEditor.test.tsx`).

### Section C — Process & Compliance
- **C1 Staging live CI workflow (`.github/workflows/ci.yml`)**: Added `workflow_dispatch` + nightly `schedule` `staging-live-tests` job targeting `environment: staging` (skipped on forks, guarded against production URL) plus idempotent migration re-run & extra SQL verification suites (`ciWorkflow.test.ts`).
- **C2 Live 3-run Gemini golden evaluation (`server/evals/runEval.ts`, `goldenSet.ts`, `evals/results/`)**: Executed 21 cases × 3 runs live (`gemini-2.5-flash`: `poor=4.0, ok=48.8, excellent=94.9, maxSpread=5.0`) alongside all 4 A1 malformed model-output checks (`goldenEvalHarness.test.ts`).
- **C3 Config-driven legal values & build guard (`client/src/config/{legal,legalGuard}.ts`, `vite.config.ts`, `.github/workflows/ci.yml`, `render*.yaml`)**: Parameterized legal pages via `VITE_LEGAL_*`, tree-shook placeholders from prod bundles, blocked prod builds if placeholders remain, and added CI grep verification (`legalAndConsent.test.tsx`, `ciWorkflow.test.ts`).
- **C4 Documentation & SQL consolidation (`README.md`, `client/.env.example`, `server/.env.example`, `CHANGES.md`, `REVIEW_REPORT.md`, `supabase/apply_migrations_*.sql`)**: Updated launch checklists, per-role env tables, breaking changes, and consolidated SQL bundles.

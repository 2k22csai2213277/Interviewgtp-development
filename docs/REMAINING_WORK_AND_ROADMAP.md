# InterviewGPT — Remaining Work & Prioritized Gap Analysis

**Last Audited:** 2026-12-30  
**Scope:** Covers all verified gaps across `d7d95a04` (production repo), `c833faf4` + uncommitted workspace (`Interview-GPT` dev), Supabase, Render, Billing, Legal, AI, Worker, and Testing.  
**Launch Classification:**

- **Required before public paid launch (Gate A / Gate B)**
- **Recommended before scaling**
- **Optional future improvements**

---

## P0 — Critical (Security, Data Loss, Payment Integrity, Production-Breaking)

### P0-1: Verify Live Render API Commit SHA, Worker Service Presence & `EMAIL_ENABLED=false`

- **Classification:** Required before public paid launch
- **Problem:** Live Render Dashboard inspection was blocked at `https://dashboard.render.com/login-next` (session `d43eee74`). While `interview-gpt-3i1i.onrender.com` served updated bundle `assets/index-Bl1pvOrL.js` and `/ready` returned `200`, the API service commit SHA, whether a separate Background Worker service exists/is deployed on Render, and Render dashboard `EMAIL_ENABLED=false` settings remain **unverified**.
- **Evidence:** `render.yaml` (`interviewgpt-api-vaibhav1930`, `interviewgpt-worker-vaibhav1930`), `server/src/worker.ts`, `server/src/jobs/accountDeletion.ts:83`. Previously viewed Render service list showed only `interviewgpt` and `Interview-GPT` active.
- **Why It Matters & Impact:** Without a running worker, scheduled jobs (`spacedRepetition`, `annualQuestionRefresh`, `aiLogRetention` 30-day log cleanup) never execute; and without `STRIPE_SECRET_KEY` on the worker/API running deletion jobs, paid user deletion aborts at Step 2.
- **Recommended Solution:** Sign in to Render Dashboard, confirm `interviewgpt` and `Interview-GPT` are `Live` at commit `d7d95a04`, verify or provision the worker service (`npm run worker`, `starter` plan, `EMAIL_ENABLED=false`, `STRIPE_SECRET_KEY` before Pro accounts exist), and confirm no `EMAIL_ENABLED=true` override exists.
- **Dependencies:** Render Dashboard access. **Complexity:** Small.
- **Verification:** Screenshot/confirm `d7d95a04` commit SHA on API, frontend, and worker; confirm `EMAIL_ENABLED=false` in Render Environment tabs.

### P0-2: Confirm Rotation of Previously Exposed Production & Staging Credentials

- **Classification:** Required before public paid launch
- **Problem:** Historical pre-cleanup commits on local-only branches (`feat/ui-redesign` `1c12bdaf`, `hotfix/leaderboard-email-privacy` `78e8ced2`) contained `.env` / `AIzaSy` keys; previously exposed prod keys (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, etc.) and staging DB password + `sb_secret_...` key shared in earlier troubleshooting lack external rotation confirmation (`PRODUCTION_READINESS_REPORT.md` items #2, #4, #5).
- **Evidence:** `PRODUCTION_READINESS_REPORT.md:22-23, 79-88`; local branch history inspection (`78e8ced2`, `1c12bdaf`).
- **Impact:** Stale unrotated keys expose external quotas, storage, or databases if accessible via archived logs/local copies.
- **Recommended Solution:** Rotate all affected credentials in Supabase (`khxolzqbchsynbnkefde`, `ujeqfvuvkaslgymocueo`), Google AI Studio, OpenAI, Upstash Redis, and Resend; update Render & local `.env*`; decide whether to delete local-only historical branches (`feat/ui-redesign`, `hotfix/leaderboard-email-privacy`).
- **Dependencies:** Provider dashboards. **Complexity:** Small.
- **Verification:** Confirm old keys return `401`/`403` and `/ready` stays `200` after updating Render env.

### P0-3: Broken Password Reset Recovery Completion Flow on Frontend

- **Classification:** Required before public paid launch
- **Problem:** `Login.tsx:50` triggers `supabase.auth.resetPasswordForEmail(email, { redirectTo: "${origin}/login" })`, and `server/src/routes/auth.ts:310` exposes `POST /api/v1/auth/reset-password`, **but** there is no frontend password-reset page/form (`updateUser` or `/api/auth/reset-password` caller) anywhere in `client/src/`. Furthermore, `client/src/lib/supabase.ts:14` sets `detectSessionInUrl: false` and `App.tsx:84` redirects `#access_token=...` or `?code=...` to `AuthCallback.tsx`, which only processes PKCE `code` and navigates to `/dashboard`.
- **Evidence:** `client/src/pages/Login.tsx:42-60`, `client/src/App.tsx:80-90`, `client/src/pages/AuthCallback.tsx:48-63`, repo-wide grep returning 0 client callers for `reset-password` or `updateUser`.
- **Why It Matters & Impact:** Users requesting a password reset cannot actually enter a new password after clicking their email recovery link.
- **Recommended Solution:** Add a dedicated `/reset-password` (or recovery mode handler in `AuthCallback.tsx`) that establishes the recovery session (handling `type=recovery` PKCE `code` or hash tokens), prompts for a 12-char + complexity password, calls `POST /api/v1/auth/reset-password` (or `supabase.auth.updateUser`), clears stale sessions, and redirects to `/login`.
- **Dependencies:** Supabase Auth Redirect URL allowlist including `/reset-password`. **Complexity:** Medium.
- **Verification:** End-to-end test triggering `forgot-password`, opening recovery redirect, setting new password, logging in with new password, verifying old token revoked.

### P0-4: Production Backup / PITR & Render Always-On Tier Before Accepting Paid Customers

- **Classification:** Required before public paid launch
- **Problem:** Production migration `019` proceeded without confirmed Supabase scheduled backups or PITR (`supabase` free tier has no automated daily backups/PITR). Additionally, Render free tiers sleep after 15 minutes and offer no Background Worker (`render.yaml` specifies `plan: starter`).
- **Evidence:** `README.md:150-154`, `PRODUCTION_READINESS_REPORT.md:108, 130, 198`.
- **Impact:** Accidental data corruption or webhook/worker missed execution cannot be rolled back cleanly without WAL/PITR, and cold starts break webhook/SSE responsiveness.
- **Recommended Solution:** Upgrade production Supabase to Pro + PITR before paid launch and ensure Render API & Worker run on `starter` (always-on) with monthly staging restore drills (`supabase/tests/rls_verification.sql`).
- **Dependencies:** Supabase & Render paid billing plans. **Complexity:** Small (ops).
- **Verification:** Confirm active daily snapshot + WAL PITR status in Supabase dashboard and live non-sleeping API/worker responses.

### P0-5: Global AI Daily/Monthly Spend Circuit Breaker & Provider Hard Caps

- **Classification:** Required before public paid launch
- **Problem:** Per-user quotas (`usage_counters`), `MAX_MOCK_TURNS=15`, and token telemetry exist, **but there is no global in-app AI daily/monthly USD spend cap or global kill-switch**, and external Gemini/OpenAI monthly hard caps cannot be verified from code.
- **Evidence:** `server/src/services/entitlements.ts`, `server/src/services/ai/*`, `PRODUCTION_READINESS_REPORT.md:26, 64-65`.
- **Impact:** Coordinated free-tier signups or heavy Pro usage could cause unbounded Gemini/OpenAI spend.
- **Recommended Solution:** Set hard monthly spending caps in Google AI Studio and OpenAI dashboards immediately; optionally add a Redis/DB global daily token budget guard checking total platform usage before AI calls.
- **Dependencies:** Provider dashboards / `usage_counters` global counter. **Complexity:** Small (caps) / Medium (in-app breaker).
- **Verification:** Confirm dashboard caps exist; if in-app breaker added, test HTTP `503` trip when threshold exceeded.

---

## P1 — High (Essential Functionality, Security Hardening, Reliability)

### P1-1: Verify Migration `019` Constraints & Column Grants Directly + Align `dev` Repo Password Policy & `resend` Version

- **Classification:** Required before public paid launch
- **Problem:**
  1. `khxolzqbchsynbnkefde` migration `019` columns were verified via `inspect_schema_requirements`, but `pg_constraint` (`profiles_leaderboard_display_name_check`, `profiles_leaderboard_opt_in_requires_name_check`) and `authenticated` column grants (`information_schema.column_privileges`) could not be queried via PostgREST REST.
  2. Development repo (`origin/main` @ `c833faf4` & uncommitted `Interview-GPT`) still uses `min(10)` password validation (`auth.ts`, `Signup.tsx` `"At least 8 characters"` placeholder) and `"resend": "^4.1.2"` vs prod `d7d95a04` (`min(12)` + complexity, `resend ^6.51.2`).
- **Evidence:** `Interview-GPT/server/src/routes/auth.ts:91`, `Interview-GPT/client/src/pages/Signup.tsx:17,122`, `Interview-GPT/server/package.json:36`.
- **Recommended Solution:** Run the read-only `pg_constraint` + `column_privileges` query in prod SQL Editor once; sync `d7d95a04` security fixes (`12`-char password policy, `resend ^6.51.2`, etc.) cleanly back into `Interviewgtp-development` when ready.
- **Dependencies:** SQL Editor / dev commit. **Complexity:** Small.
- **Verification:** SQL query returns both constraints + `UPDATE` grants on both columns; dev passes `146/146` + `101/101` tests and `npm audit --omit=dev` = 0 vulns.

### P1-2: Legal Counsel Review (Indian DPDP Act 2023, IT Rules 2021, GST) & Live `VITE_LEGAL_*` Audit

- **Classification:** Required before public paid launch (Gate B)
- **Problem:** `Terms.tsx:17` sets minimum age to **16**, whereas India's DPDP Act 2023 requires **18** for valid consent without verifiable parental consent; `Privacy.tsx` lacks a named Grievance Officer & SLA under IT Rules 2021; `Pricing.tsx` INR prices (`₹499/mo`, `₹4,990/yr`) lack explicit GST-inclusive/exclusive tax disclosure. Also local `client/.env` lacks `VITE_LEGAL_*` vars (Render static site values should be verified).
- **Evidence:** `client/src/pages/Terms.tsx:17`, `client/src/pages/Privacy.tsx`, `client/src/pages/Pricing.tsx:61,78`, `PRODUCTION_READINESS_REPORT.md:120-124`.
- **Recommended Solution:** Counsel sign-off on DPDP age/parental consent, Grievance Officer contact & timeline, and GST treatment; verify real non-placeholder `VITE_LEGAL_*` in Render prod & staging static site builds (`legalGuard.ts` enforced on prod build in `vite.config.ts`).
- **Dependencies:** Legal review. **Complexity:** Small (code edits once reviewed).
- **Verification:** `LEGAL_CONFIG` renders non-placeholder entity/grievance/tax language across `/terms`, `/privacy`, `/refund`.

### P1-3: Browser Signup Bypasses Express Signup Protections + Missing Cloudflare Turnstile Widget

- **Classification:** Required before public paid launch
- **Problem:** `client/src/hooks/useAuth.ts:81` calls `supabase.auth.signUp()` directly rather than `POST /api/v1/auth/signup`. Consequently, server-side `signupLimiter` (5/hr/IP), `COMMON_PASSWORDS` / email-substring checks in `validatePasswordPolicy()`, and `verifyTurnstileToken()` are skipped by browser users; meanwhile `Signup.tsx` renders no Turnstile widget so `TURNSTILE_ENABLED` remains `false`.
- **Evidence:** `client/src/hooks/useAuth.ts:77-103`, `client/src/pages/Signup.tsx`, `server/src/routes/auth.ts:72-102, 174-243`.
- **Why It Matters & Impact:** Automated bot signups can abuse Supabase Auth signup quota or pick common 12-char passwords accepted by Supabase unless Supabase Auth's own CAPTCHA & password checks handle them.
- **Recommended Solution:** Integrate Turnstile widget on `Signup.tsx` (and `Login.tsx` / password reset) passing `captchaToken` either into `supabase.auth.signUp({ options: { captchaToken } })` (with separate dev/prod site keys) or routing signup via `POST /api/v1/auth/signup`, then enable `TURNSTILE_ENABLED=true` / Supabase Auth CAPTCHA together.
- **Dependencies:** Cloudflare Turnstile site/secret keys per env. **Complexity:** Medium.
- **Verification:** Signup rejects missing/invalid CAPTCHA token and passes with valid token in both environments.

### P1-4: Custom Verified Domain Required Before Enabling Resend (`EMAIL_ENABLED`)

- **Classification:** Required before public paid launch (if emails enabled)
- **Problem:** Local `server/.env` sets `RESEND_FROM_EMAIL` to an `@gmail.com` address, which Resend rejects (`403` unverified domain), and `render.yaml` sets `EMAIL_ENABLED="false"` (`RESEND_FROM_EMAIL` uses `sync: false`).
- **Evidence:** `PRODUCTION_READINESS_REPORT.md:20, 47-49, 100-102`, `render.yaml:43-48`.
- **Recommended Solution:** Keep `EMAIL_ENABLED=false` until a verified custom domain (SPF/DKIM/DMARC verified in Resend) is configured in `RESEND_FROM_EMAIL` for both API and Worker.
- **Dependencies:** Custom domain DNS + Resend verification. **Complexity:** Small.
- **Verification:** Send 1 test report/reminder email in staging with `EMAIL_ENABLED=true` and confirm `200 OK` Resend ID without XSS.

### P1-5: Resume & Topic AI Question Generation Lacks OpenAI Failover & Floods Public Question Bank

- **Classification:** Recommended before scaling (Reliability / Data Hygiene)
- **Problem:**
  1. `server/src/services/supabase/topicQuestions.ts` (`createTopicQuestionPayloads` lines 100-187 and `loadResumeQuestions` lines 228-288) calls **only** `generateGeminiJson` (zero OpenAI failover when Gemini is down/unconfigured).
  2. `loadTopicQuestions()` (`topicQuestions.ts:338-342`) _always_ calls `ensureTopicQuestions()` when `topicFilter` resolves, generating and inserting brand-new `is_published: true` questions into `public.questions` on every practice start rather than checking/sampling existing matching DB questions first.
  3. `loadResumeQuestions()` (`topicQuestions.ts:307`) inserts resume-derived questions with `is_published: true` and `owner_user_id: null` (exposing them in the global Question Bank and `questions_public`!).
- **Evidence:** `server/src/services/supabase/topicQuestions.ts:182-187, 291-308, 338-342` vs `server/src/routes/mock.ts:113-131` (which properly uses `owner_user_id` + `is_published: false`).
- **Impact:** Duplicate questions accumulate in the public bank; resume-derived questions may leak into other users' Question Bank; Gemini outages break resume/topic practice entirely even when OpenAI is healthy.
- **Recommended Solution:** Reuse existing DB questions before generating when `topicFilter` matches; set `owner_user_id` + `is_published: false` on resume-generated questions (`loadResumeQuestions` queries by `generated_question_ids` regardless of `is_published`); add Gemini -> OpenAI failover matching `mockInterviewer.ts`.
- **Dependencies:** None (existing OpenAI client). **Complexity:** Medium.
- **Verification:** Unit tests verifying topic bank reuse, `is_published: false` + `owner_user_id` on resume questions, and OpenAI failover.

### P1-6: Fix Broken Local `REDIS_URL` (`NXDOMAIN`) & Missing Staging Redis (`server/.env.staging`)

- **Classification:** Recommended before scaling
- **Problem:** Local `server/.env` points `REDIS_URL` to defunct `major-killdeer-126173.upstash.io` (`NXDOMAIN`), and `server/.env.staging` leaves `REDIS_URL` empty (relying on single-process in-memory Map fallback for rate limiters and cache invalidation).
- **Evidence:** `PRODUCTION_READINESS_REPORT.md:21, 44-46, 95-97`, `server/src/middleware/rateLimiter.ts:25-30`.
- **Impact:** Multi-instance horizontal scaling without Redis splits rate-limit counters and cache invalidation across instances.
- **Recommended Solution:** Provision a live Upstash free-tier Redis URL for local/staging dev testing; confirm production Render `REDIS_URL` alerts if `/ready` reports `"redis":"degraded"`. _(Current live `/ready` on both prod and dev returns `"redis":"ok"`!)_
- **Dependencies:** Upstash account. **Complexity:** Small.
- **Verification:** Redis `PING` returns `PONG` locally and `/ready` returns `"redis":"ok"`.

---

## P2 — Medium (Security Hygiene, Configuration Drift, Maintainability, UX)

### P2-1: Tighten `public.resumes` Client RLS Policy & Align `render.yaml` Blueprint Drift

- **Classification:** Recommended before scaling
- **Problem:**
  1. `001_initial_schema.sql:198` still allows direct `authenticated` `INSERT/UPDATE/DELETE` on `public.resumes` (`003_security_hardening.sql` revoked client writes on every other server-owned table).
  2. `render.yaml` defines service names `interviewgpt-api-vaibhav1930` & `interviewgpt-vaibhav1930` (`CORS_ORIGIN=https://interviewgpt-vaibhav1930.onrender.com`) whereas live Render services are `interviewgpt-z7ns` & `interview-gpt-3i1i`; additionally `render.yaml` static CSP omits `blob:` on `frame-src` (needed by `SessionResults.tsx` PDF preview) and Google Fonts (`render.staging.yaml` & `client/public/_headers` already include both).
- **Evidence:** `supabase/migrations/001_initial_schema.sql:198-200`, `render.yaml:49-100`, `client/public/_headers:2`.
- **Recommended Solution:** New migration revoking client writes on `public.resumes` (`service_role` + `SELECT` for owner); align `render.yaml` CSP + verified service URLs/tests (`configValidation.test.ts`).
- **Complexity:** Small.

### P2-2: Question Average Refresh Trigger (`AFTER INSERT` Only) & SSE Mid-Stream Error Handling

- **Classification:** Recommended before scaling
- **Problem:**
  1. `trg_update_question_avg` (`001_initial_schema.sql:252-254`) fires `AFTER INSERT ON evaluations` only. If an evaluation first fails (`status='failed'`) and is later retried cleanly via `upsert` (`evaluator.ts:223`), Postgres performs an `UPDATE`, skipping `refresh_question_avg()`.
  2. In `server/src/routes/mock.ts:356-412`, if `buildMockTurn` succeeds, `res.writeHead(200, "text/event-stream")` writes SSE chunks; if an error occurred _after_ `res.writeHead`, Express `errorHandler` cannot send JSON (currently all awaits finish _before_ `res.writeHead(200)`, which is good, though any DB write failure inside lines 422-430 emits after chunk stream starts).
- **Evidence:** `supabase/migrations/001_initial_schema.sql:236-254`, `server/src/services/ai/evaluator.ts:222-244`, `server/src/routes/mock.ts:412-444`.
- **Recommended Solution:** Migration updating `trg_update_question_avg` to `AFTER INSERT OR UPDATE OF status, score` (computing `attempt_count` idempotently via `count(*)`, not `attempt_count + 1`). Also run `TRUST_PROXY_HOPS` live-header check on prod/dev API logs to confirm exact hop depth (`1` vs `3` behind Cloudflare+Render).
- **Complexity:** Small.

### P2-3: Reconcile `render.yaml` / Blueprint `GEMINI_MODEL` & Uncommitted `Interview-GPT` Workspace Changes

- **Classification:** Recommended before scaling
- **Problem:** `Interview-GPT` (dev workspace) holds 47 uncommitted modified/untracked files (`ci.yml`, `legalGuard.ts`, `stagingIsolation.test.ts`, `PRODUCTION_READINESS_REPORT.md`, etc.) not yet committed cleanly to `origin/main` (`c833faf4`), and `origin/main` lacks `d7d95a04` security updates (`resend ^6.51.2`, 12-char passwords).
- **Evidence:** `git -C Interview-GPT status -s` (`47` lines), `git diff HEAD c833faf4`.
- **Recommended Solution:** Commit clean dev Gate A changes + port `d7d95a04` security fixes (`12`-char password, `resend ^6.51.2`) to `origin/main` (`2k22csai2213277/Interviewgtp-development`), keeping prod `old-origin` clean.
- **Complexity:** Small.

---

## P3 — Low (Polish, Performance Optimization, Future Enhancements)

### P3-1: OpenAPI Specification Drift (`server/src/docs/openapi.ts`)

- **Classification:** Optional future improvement
- **Evidence:** `openapi.ts:45` lists 6 languages and `25_000` char limit vs `routes/code.ts:12` (8 languages, `32_000` limit); `openapi.ts:34` requires `company` and allows duration `10..60` vs `routes/mock.ts:44` (optional `company`, duration `15|30|45`); `openapi.ts` still documents `server` route schemas manually instead of sharing Zod schemas cleanly.
- **Complexity:** Small.

### P3-2: Legacy `leaderboard_weekly` Table Cleanup & Monaco Bundle Optimization

- **Classification:** Optional future improvement
- **Evidence:** `leaderboard_weekly` (`001`) is never queried by `/api/analytics/leaderboard` (which aggregates `sessions` + `profiles`); Vite build emits chunk warning for `monaco` (`2,874.54 kB` raw / `749.05 kB` gzip) and Rollup `zod/v4` `@__PURE__` annotation warnings (`task-7794.log:112-123, 204-209`). Hidden Sentry source-map upload (`VITE_SOURCEMAPS=true`) is available but not wired into CI/Render build yet.
- **Complexity:** Small–Medium.

### P3-3: Enable Sandboxed Code Execution (`Judge0` / `Piston`) & Full Bilingual/Multi-Voice TTS

- **Classification:** Optional future improvement
- **Evidence:** Production and staging intentionally set `CODE_EXEC_PROVIDER=disabled` (`503`), while `codeRunner.ts` fully supports external Judge0 & Piston instances once self-hosted/provisioned (`CODE_EXEC_URL`, `CODE_EXEC_API_KEY`). Local dev confirmed Docker Piston working on `127.0.0.1:2000`.
- **Complexity:** Medium (ops hosting).

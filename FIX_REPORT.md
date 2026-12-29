# InterviewGPT Independent Review Remediation Report (`FIX_REPORT.md`)

- **Branch**: `fix/review-findings` (branched from `hardening/production-ready`)
- **Date**: 2026-12-20
- **Scope**: Section A (Critical/High A1–A5), Section B (Medium B1–B8), Section C (Process & Compliance C1–C4), and Mandatory Final Verification (1–7).

---

## Executive Summary

| Section               | Fixed | Blocked                                            | Needs Decision | Notes                                                                                                                                                                                                     |
| --------------------- | ----- | -------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Section A (A1–A5)** | **5** | **0** _(1 live Stripe check blocked pending keys)_ | **0**          | All A1–A5 regressions fixed, tested red-to-green, and verified; A3 unit tests pass with mocked Stripe SDK (`stripe listen` live verification documented as BLOCKED below).                                |
| **Section B (B1–B8)** | **8** | **0**                                              | **0**          | All B1–B8 fixes verified with unit, integration, build, audit, and Docker Postgres tests (`0` prod advisories on `server/` and `client/`).                                                                |
| **Section C (C1–C4)** | **4** | **0**                                              | **0**          | C1 CI staging job added; C2 live 3-run Gemini eval passed (`poor=4.0, ok=48.8, excellent=94.9, maxSpread=5.0`); C3 legal build guard & zero `dist/` placeholders verified; C4 docs + SQL bundles updated. |

---

## Per-Task Remediation Matrix

| Task                                                           | Status                                         | Root Cause                                                                                                                                                                                                                | Fix (`file:line`)                                                                                                                                                                                                                                                                      | Regression Test & Red-to-Green Evidence                                                                                                                                                                                       |
| -------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A1** Evaluator strict rubric bounds & quota refund           | **FIXED**                                      | `normalizeAndVerifyEvaluation` previously allowed 0–100 per criterion and scaled over-range sums down (`scale = 100 / rawSum`), turning malicious/broken outputs into `100`.                                              | `server/src/services/ai/evaluator.ts:70-175,411,494` (`resolveRubricBounds`, strict per-criterion bounds check, no scaling, 1 retry, `failed` save + `503`); `server/src/controllers/evaluateController.ts:6,59` (`refundEvaluationQuota`); `supabase/migrations/013_quota_refund.sql` | `server/tests/evaluatorBounds.test.ts` — Red (`3/3` failed before scaling removal) -> Green (`3/3` passed); live 4-input `tsx` probe confirmed `[reject, 45, reject, reject]`.                                                |
| **A2** Role-aware lazy config validation for Worker            | **FIXED**                                      | `config.ts` validated on import and demanded `CORS_ORIGIN` even when booting the background worker.                                                                                                                       | `server/src/config.ts:111-180` (`validateConfig(env, { role: "api" \| "worker" })`, lazy `getConfig()`); `server/src/index.ts`, `server/src/worker.ts`, `render.yaml`, `render.staging.yaml`                                                                                           | `server/tests/configValidation.test.ts` — Red (worker env failed missing `CORS_ORIGIN`) -> Green (`2/2` passed); live `NODE_ENV=production node dist/worker.js` booted without `CORS_ORIGIN` or `STRIPE_*`.                   |
| **A3** Idempotent Stripe webhooks & double-billing guard       | **FIXED** _(Live `stripe listen` **BLOCKED**)_ | Webhook inserted `stripe_events` before processing (losing retries on DB error), ignored Supabase `{ error }`, allowed old subscription events to overwrite newer subscriptions, and allowed checkout when already `pro`. | `server/src/routes/stripe.ts:157,231-294,310-341,390-497`; `supabase/migrations/014_stripe_webhook_safety.sql` (`status`, `updated_at`, `last_stripe_event_at`)                                                                                                                        | `server/tests/stripe.test.ts` — Red (`3/3` new cases failed) -> Green (`8/8` passed: DB failure returns 500 & retries succeed, old subscription ignored, out-of-order guarded, Pro checkout returns 409).                     |
| **A4** Stale job reclaim, backoff, failed UI & retry           | **FIXED**                                      | `claim_next_job` skipped stuck `processing` rows, used fixed 30s backoff, ignored job/session DB errors, and left exhausted scorecards stuck polling.                                                                     | `supabase/migrations/015_job_reclaim.sql`; `server/src/jobs/queue.ts:30,181-191,259`; `server/src/controllers/sessionController.ts:320` (`retrySessionScorecard`); `client/src/pages/SessionResults.tsx`                                                                               | `server/tests/jobReclaimAndRetry.test.ts` (`3/3`), `supabase/tests/job_reclaim_verification.sql` (live Postgres `DO` pass), `client/src/tests/appFlows.test.tsx` (Retry button RTL pass).                                     |
| **A5** Resilient async account deletion                        | **FIXED**                                      | `DELETE /me` ignored `storage.remove()` `{ error }`, logged Stripe errors without retrying, and deleted DB rows before Auth user deletion.                                                                                | `server/src/jobs/accountDeletion.ts:43`; `server/src/jobs/queue.ts:85,227`; `server/src/routes/auth.ts` (`202 scheduled`); `server/src/middleware/authMiddleware.ts` (`403` on `deletion_requested_at`); `supabase/migrations/016_account_deletion_cascade.sql`                        | `server/tests/accountDeletion.test.ts` (`2/2` passed: Stripe failure blocks deletion & retries; storage error halts & retries; `202` blocks login); `supabase/tests/account_deletion_coverage.sql` (live Postgres `DO` pass). |
| **B1** Render `/health` liveness vs `/ready` Redis degradation | **FIXED**                                      | Render healthcheck hit `/ready` which failed `503` when optional Redis was offline.                                                                                                                                       | `render.yaml`, `render.staging.yaml` (`healthCheckPath: /health`); `server/src/lib/lifecycle.ts:14-45` (`redis: "degraded"` returns `200`)                                                                                                                                             | `server/tests/healthAndShutdown.test.ts` — Red (503 on Redis outage) -> Green (`2/2` passed).                                                                                                                                 |
| **B2** Distributed token revocation & auth cache invalidation  | **FIXED**                                      | `revokedTokens` and `authCache` lived purely in-process memory.                                                                                                                                                           | `server/src/middleware/authMiddleware.ts:157-205` (`createAuthStateManager`, Redis TTL revocation + Pub/Sub eviction); `server/src/services/redis/cache.ts`                                                                                                                            | `server/tests/authDistributedCache.test.ts` — Red (missing `createAuthStateManager`) -> Green (`1/1` passed across two simulated instances sharing Redis double).                                                             |
| **B3** UTC quota rollover & timezone change rate limit         | **FIXED**                                      | `entitlements.ts` keyed daily/monthly counters on editable `profiles.timezone`.                                                                                                                                           | `server/src/services/entitlements.ts:35-42,74-108,142-167`; `server/src/middleware/rateLimiter.ts:189` (`timezoneChangeLimiter` 3/24h); `server/src/routes/auth.ts:310-320`                                                                                                            | `server/tests/entitlements.test.ts` — Red (`dailyPeriodKey` shifted date to `2026-06-16`) -> Green (`3/3` passed: UTC rollover immune to timezone flip; 4th timezone edit returns 429).                                       |
| **B4** Atomic Redis Lua rate limiter                           | **FIXED**                                      | `HybridWindowStore` used separate pipeline `INCR` + `PTTL` then `PEXPIRE`.                                                                                                                                                | `server/src/middleware/rateLimiter.ts:6-96` (`LUA_INCR_EXPIRE_SCRIPT` via `eval`); `README.md:142` (per-instance fallback documented)                                                                                                                                                  | `server/tests/rateLimiterAtomic.test.ts` — Red (`HybridWindowStore` not exported / used pipeline) -> Green (`2/2` passed).                                                                                                    |
| **B5** DB & API premium question exclusion                     | **FIXED**                                      | `questions_public` exposed `is_premium = true` rows (`body`, `hint`) to any authenticated PostgREST client; Free API list left `body`/`hint`.                                                                             | `supabase/migrations/017_questions_public_free_only.sql` (`AND is_premium = false`); `server/src/lib/questionSanitizer.ts:7-14`; `supabase/tests/rls_verification.sql:35-46,120-128`                                                                                                   | `server/tests/rlsMigration.test.ts` (`4/4`), `server/tests/entitlements.test.ts` (`3/3`) — Red -> Green; verified live in Docker Postgres via `rls_verification.sql`.                                                         |
| **B6** Dependency upgrades & Express 5 migration               | **FIXED**                                      | `server` production deps had 25 moderate advisories (`@sentry/node@8`, `express@4` `qs`, `semver`).                                                                                                                       | `server/package.json` (`@sentry/node@^11`, `express@^5`, `@types/express@^5`); `server/tests/security/idorMatrix.test.ts:74-96` (`layer.rawPath`)                                                                                                                                      | `server/tests/dependenciesAndPdf.test.ts` — Red (`sentryMajor = 8`) -> Green (`2/2` passed); `npm audit --omit=dev` -> **0 vulnerabilities** (`server/` & `client/`).                                                         |
| **B7** Supabase CLI config & schema self-check                 | **FIXED**                                      | Manual SQL Editor runs caused schema drift; boot & `/ready` didn't verify tables/columns/RPCs.                                                                                                                            | `supabase/config.toml`; `supabase/migrations/018_schema_self_check.sql`; `server/src/services/supabase/schemaCheck.ts`; `server/src/lib/lifecycle.ts`; `server/src/app.ts:108-117`; `server/src/index.ts`; `server/src/worker.ts`; `README.md:147`                                     | `server/tests/schemaCheck.test.ts` — Red (missing `config.toml` & `schemaCheck.ts`) -> Green (`2/2` passed: `/ready` returns `503` on missing table/column/RPC).                                                              |
| **B8** Disabled code execution UI gating (Option b)            | **FIXED**                                      | UI showed disabled `Run Code`, `Console Output`, and coding-execution copy when `CODE_EXEC_PROVIDER=disabled`.                                                                                                            | `client/src/components/session/AnswerEditor.tsx:138-285` (hides `Run Code` & runner panel when no language `available`); `client/src/pages/Landing.tsx:39-48`; `client/src/pages/Session.tsx:276-285`                                                                                  | `client/src/tests/answerEditor.test.tsx` — Red (`2 failed`) -> Green (`4/4` passed).                                                                                                                                          |
| **C1** Staging live CI workflow                                | **FIXED**                                      | CI lacked `workflow_dispatch`/nightly `npm run test:live` job against staging Supabase.                                                                                                                                   | `.github/workflows/ci.yml:3-10,111-188` (`environment: staging`, `!github.event.repository.fork`, prod URL guard, idempotent migration re-run + SQL test suites)                                                                                                                       | `server/tests/ciWorkflow.test.ts` — Red (`1 failed`) -> Green (`3/3` passed).                                                                                                                                                 |
| **C2** Live 3-run Gemini golden evaluation                     | **FIXED**                                      | Golden eval lacked variance (`<= 10`) gate, A1 malformed checks, and committed live report.                                                                                                                               | `server/evals/goldenSet.ts:213-270`; `server/evals/runEval.ts:48-274`; `server/evals/results/golden-eval-report.{json,md}`                                                                                                                                                             | `server/tests/goldenEvalHarness.test.ts` — Red (`3/3` failed) -> Green (`3/3` passed); live `npm run eval` (63 `gemini-2.5-flash` calls + 4 A1 cases): **`poor=4.0, ok=48.8, excellent=94.9, maxSpread=5.0`**.                |
| **C3** Config-driven legal details & prod build guard          | **FIXED**                                      | Legal pages hardcoded `[COMPANY LEGAL NAME]` etc. with no production build/CI check.                                                                                                                                      | `client/src/config/{legalGuard,legal}.ts`; `client/src/pages/{Terms,Privacy,Refund}.tsx`; `client/vite.config.ts`; `.github/workflows/ci.yml`; `render.yaml`, `render.staging.yaml`, `client/.env.example`                                                                             | `client/src/tests/legalAndConsent.test.tsx` (`3/3` passed); verified bare `npx.cmd vite build` exits `1` blocking placeholders and configured prod `dist/` grep finds `0` leaked placeholders.                                |
| **C4** Docs, env examples, changelog & SQL bundles             | **FIXED**                                      | Needed updated env tables, launch checklist, breaking changes, and `013_to_018` SQL bundle.                                                                                                                               | `README.md`, `server/.env.example`, `CHANGES.md`, `REVIEW_REPORT.md`, `supabase/apply_migrations_013_to_018.sql`, `supabase/apply_migrations_002_to_018.sql`                                                                                                                           | `server/tests/docsAndEnvExample.test.ts` (`2/2` passed); Docker Postgres applied `001` + `002..018` (x2) + `013..018` + all 3 SQL test suites with exit code `0`.                                                             |

---

## Mandatory Final Verification Results

### 1. Clean Install, Lint, Typecheck, Tests & Coverage, Build, Audit

- **Server** (`server/`):
  - `npm.cmd ci`: PASS (`421` packages installed)
  - `npm.cmd run lint`: PASS (`0` warnings/errors)
  - `npm.cmd run typecheck`: PASS (`0` errors)
  - `npx.cmd vitest run --coverage`: **PASS** — **37 / 37 test files, 117 / 117 tests passed**
    - Overall `server/src` line coverage: **82.64%** (Statements `79.50%`, Branches `59.25%`, Functions `80.15%`, >= `82%` baseline met)
  - `npm.cmd run build`: PASS
  - `npm.cmd audit --omit=dev`: **PASS — 0 vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low)
- **Client** (`client/`):
  - `npm.cmd ci`: PASS (`621` packages installed)
  - `npm.cmd run lint`: PASS (`0` warnings/errors)
  - `npm.cmd run typecheck`: PASS (`0` errors)
  - `npx.cmd vitest run --coverage`: **PASS** — **11 / 11 test files, 33 / 33 tests passed**
    - Overall `client/src` line coverage: **71.62%** (Statements `71.62%`, Branches `62.64%`, Functions `44.40%`, >= `71%` baseline met)
  - `npm.cmd run build`: PASS (with `VITE_LEGAL_*` configured; bare `npx.cmd vite build` without them exits `1` cleanly, and `dist/` scan confirms zero leaked bracketed placeholders)
  - `npm.cmd audit --omit=dev`: **PASS — 0 vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low)

### 2. A1 Probe Re-Verification

Executed directly against `server/src/services/ai/evaluator.ts` (`normalizeAndVerifyEvaluation`):

- `{correctness: 60, depth: 50, examples: 40, clarity: 70}` (score 55) -> `REJECTED: Invalid evaluation breakdown for question probe-q: "correctness" (60) exceeds max (40)`
- `{correctness: 10, depth: 25, examples: 5, clarity: 5}` (score 45) -> `SCORE 45`
- `{correctness: 0, depth: 0, examples: 0, clarity: 100}` (score 5) -> `REJECTED: Invalid evaluation breakdown for question probe-q: "clarity" (100) exceeds max (15)`
- `{correctness: 45, depth: 30, examples: 25, clarity: 20}` (score 90) -> `REJECTED: Invalid evaluation breakdown for question probe-q: "correctness" (45) exceeds max (40)`

### 3. A2 Production Worker Boot Verification

Executed `NODE_ENV=production node dist/worker.js` with worker-only env vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `EMAIL_ENABLED=false` — **no `CORS_ORIGIN`, no `STRIPE_*`**) against an isolated local schema/RPC stub:

- Logged `"InterviewGPT background worker started"` cleanly with `"env":"production"`, initialized all schedulers cleanly, and exited `0` on `SIGTERM` after verifying required schema without failing on missing `CORS_ORIGIN`.

### 4. Postgres Migration Idempotency & SQL Verification (Throwaway `pgvector/pgvector:pg16` Container)

- Applied `supabase/tests/ci_bootstrap.sql` + `supabase/migrations/001_initial_schema.sql` + `supabase/apply_migrations_002_to_018.sql` -> **PASS**
- Re-applied `supabase/apply_migrations_002_to_018.sql` (2nd full pass) -> **PASS (idempotent)**
- Re-applied `supabase/apply_migrations_013_to_018.sql` (3rd pass) -> **PASS (idempotent)**
- Executed `supabase/tests/rls_verification.sql`, `supabase/tests/job_reclaim_verification.sql`, and `supabase/tests/account_deletion_coverage.sql` -> **PASS (all 3 `DO` assertion blocks exited `0`)**
- Cleaned up throwaway container (`docker rm -f interviewgpt-verify-pg`).

---

## Consolidated SQL Migration Bundle & Deploy Order

- **Upgrade existing `012` database**: [`supabase/apply_migrations_013_to_018.sql`](file:///C:/Users/vaibh/.gemini/antigravity/scratch/Interview-GPT/supabase/apply_migrations_013_to_018.sql)
- **Full incremental `002`–`018` after `001`**: [`supabase/apply_migrations_002_to_018.sql`](file:///C:/Users/vaibh/.gemini/antigravity/scratch/Interview-GPT/supabase/apply_migrations_002_to_018.sql)
- **Exact deploy order**:
  1. Take a Supabase database snapshot / verify PITR backup.
  2. Paste and run `supabase/apply_migrations_013_to_018.sql` (which ends with `NOTIFY pgrst, 'reload schema';`) in the hosted Supabase SQL Editor **BEFORE** deploying the new API and Worker builds (because `B7` startup `assertRequiredSchema()` and `/ready` require `018_schema_self_check.sql` / `013–017` to already be present in Postgres).
  3. Set the required Render env vars (especially all 6 `VITE_LEGAL_*` vars on the client static site, `GEMINI_API_KEY` / `OPENAI_API_KEY`, `METRICS_TOKEN`, `CORS_ORIGIN`, `SUPABASE_*`).
  4. Deploy API + Worker + Static Frontend and verify `GET /health` -> `200` and `GET /ready` -> `200` (`database: "ok"`, `schema: "ok"`).

---

## Blocked Items (Requires Manual Owner Keys / External Tools)

1. **A3 Live Stripe Test Checkout & `stripe listen` Webhook Flow — BLOCKED**
   - **Why**: Live `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`, and local Stripe CLI session are not configured in this environment (all A3 logic, two-phase `stripe_events` claim/retry, stale-event guards, and 409 Pro check passed in `server/tests/stripe.test.ts` using Stripe SDK mocks & signed payloads).
   - **Exact Steps to Unblock**:
     1. Ensure `supabase/apply_migrations_013_to_018.sql` is applied in Supabase SQL Editor.
     2. Put Stripe **test-mode** keys (`sk_test_...`, `price_...` monthly & annual) into `server/.env` and start the API (`npm.cmd run dev`).
     3. Run `stripe listen --forward-to http://127.0.0.1:4000/api/v1/stripe/webhook` and copy the emitted `whsec_...` secret into `STRIPE_WEBHOOK_SECRET` in `server/.env`.
     4. Complete one test checkout via `/pricing` using Stripe test card `4242 4242 4242 4242` or run `stripe trigger checkout.session.completed` + `customer.subscription.deleted`, confirming `stripe_events.status = 'done'` and `profiles.plan` transitions cleanly.

---

## Exact Commands to Reproduce Verification

```powershell
# Server full verification & coverage
cd server
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npx.cmd vitest run --coverage
npm.cmd run build
npm.cmd audit --omit=dev

# Client full verification & coverage (with production VITE_LEGAL_* config)
cd ..\client
$env:NODE_OPTIONS="--max-old-space-size=1024"
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npx.cmd vitest run --coverage
$env:VITE_LEGAL_COMPANY_NAME="InterviewGPT Inc."
$env:VITE_LEGAL_SUPPORT_EMAIL="support@interviewgpt.example"
$env:VITE_LEGAL_JURISDICTION="Delaware, USA"
$env:VITE_LEGAL_MAILING_ADDRESS="100 Market St, Wilmington, DE 19801"
$env:VITE_LEGAL_EFFECTIVE_DATE="2026-01-01"
$env:VITE_LEGAL_REFUND_WINDOW="7-day"
npm.cmd run build
npm.cmd audit --omit=dev
```

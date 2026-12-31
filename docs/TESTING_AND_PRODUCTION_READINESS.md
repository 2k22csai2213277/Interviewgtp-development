# InterviewGPT — Testing Inventory & Production Readiness

**Last Audited:** 2026-12-30  
**Accuracy Policy:** Distinguishes directly observed post-edit verification runs from historical report runs (`REVIEW_REPORT.md`, `PRODUCTION_READINESS_REPORT.md`) and items blocked or unverified externally.

---

## 1. Automated Test Suites Inventory

### Server (`server/tests/` — Vitest + Supertest/In-Process Router Invocation)

- **44 unit/integration/security files on `d7d95a04` (45 in dev working tree adding `stagingIsolation.test.ts`), plus 3 live integration scripts (`tests/live/step{1,2,3}_*.test.ts`), 1 load soak runner (`tests/load/loadSoak.ts`), and 1 AI golden eval harness (`evals/runEval.ts`):**
  - **Security & Auth:** `authHardening.test.ts`, `authDistributedCache.test.ts`, `authorization.test.ts`, `rlsMigration.test.ts`, `security/idorMatrix.test.ts`, `security/securityRegression.test.ts`, `securityHeadersAndLimits.test.ts`, `rateLimiterAtomic.test.ts`, `questionsRefreshLockdown.test.ts`, `resumePrivacyGovernance.test.ts`, `phase1Hardening.test.ts`.
  - **Database & Schema:** `schemaCheck.test.ts`, `sessionIntegrity.test.ts`, `sessionReuseAndAbandon.test.ts`, `accountDeletion.test.ts`, `leaderboardPrivacy.test.ts`, `leaderboardDisplayName.test.ts`.
  - **AI Safety & Billing:** `evaluator.test.ts`, `evaluatorBounds.test.ts`, `aiEvaluationSafety.test.ts`, `aiFailoverAndQuota.test.ts`, `evaluateIdempotency.test.ts`, `goldenEvalHarness.test.ts`, `entitlements.test.ts`, `stripe.test.ts`.
  - **Worker, Infra & Contracts:** `backgroundWorker.test.ts`, `jobReclaimAndRetry.test.ts`, `healthAndShutdown.test.ts`, `observability.test.ts`, `configValidation.test.ts`, `renderDeploymentConfig.test.ts`, `dockerConfig.test.ts`, `ciWorkflow.test.ts`, `docsAndEnvExample.test.ts`, `apiVersioningAndDocs.test.ts`, `errorLogging.test.ts`, `codeRunner.test.ts`, `dependenciesAndPdf.test.ts`, `middlewareAndServicesCoverage.test.ts`, `mockEngine.test.ts`, `mockServerState.test.ts`, `questionFormatAndList.test.ts`, `timeConsistency.test.ts`, `coverageExpansion.test.ts`, `stagingIsolation.test.ts` _(dev workspace)_.

### Client (`client/src/tests/` & `client/tests/e2e/` — Vitest + RTL + MSW + Playwright)

- **23 Vitest files** (plus `setup.ts`): `accessibility.test.tsx`, `answerDrafts.test.tsx`, `answerEditor.test.tsx`, `appFlows.test.tsx`, `appShell.test.tsx`, `authCallback.test.tsx`, `authSimplification.test.ts`, `dashboardPhase3.test.tsx`, `decomposedComponents.test.tsx`, `errorStatesAndSentry.test.tsx`, `focusTracking.test.tsx`, `leaderboardPrivacySettings.test.tsx`, `legalAndConsent.test.tsx`, `mobileResponsive.test.tsx`, `mockRoomPhase5.test.tsx`, `pagesCoverage.test.tsx`, `performanceSplit.test.ts`, `phase7Pages.test.tsx`, `phase8Pages.test.tsx`, `questionBankPhase4.test.tsx`, `questionFormatParity.test.ts`, `sharedPrimitives.test.tsx`, `voicePracticePhase6.test.tsx`.
- **3 Playwright specs:** `tests/e2e/a11y.spec.ts` (`@axe-core/playwright` WCAG 2A/2AA on 7 public pages), `tests/e2e/userFlows.spec.ts` (mocked signup/dashboard/resume/session/Stripe/account delete), `e2e/live/liveFlows.spec.ts` (live staging Playwright config `playwright.live.config.ts`).

### SQL Database Verification Scripts (`supabase/tests/`)

- `ci_bootstrap.sql` (auth/storage schema shim for ephemeral PG16 CI)
- `rls_verification.sql` (verifies `authenticated` cannot mutate `profiles.plan`, `evaluations.score`, or select `questions.expected_answer` / premium `questions_public` rows)
- `account_deletion_coverage.sql` (fails if any `public.*` table with `user_id` lacks `ON DELETE CASCADE`)
- `job_reclaim_verification.sql` (verifies `claim_next_job` skips fresh processing locks, reclaims `>10m` stale locks, skips exhausted locks)

---

## 2. Observed Verification Evidence

### A. Directly Verified in Production Remediation Worktree (`d7d95a04` — Phase D, `2026-12-30`)

_(Verified via file timestamps running **after** all final code/test edits: client `04:50:30+05:30` after last client edit `04:49:36+05:30`; server `04:51:05+05:30` after last server edit `04:50:47+05:30`.)_

| Target                                      | Check                                                                 | Result   | Exact Evidence                                                 |
| :------------------------------------------ | :-------------------------------------------------------------------- | :------- | :------------------------------------------------------------- |
| **Client** (`task-7794.log`)                | `npm audit --omit=dev`                                                | **PASS** | `C_AUDIT:0` (`found 0 vulnerabilities`)                        |
| **Client** (`task-7794.log`)                | `eslint src`                                                          | **PASS** | `C_LINT:0`                                                     |
| **Client** (`task-7794.log`)                | `tsc -p tsconfig.json --noEmit`                                       | **PASS** | `C_TC:0`                                                       |
| **Client** (`task-7794.log`)                | `vitest run`                                                          | **PASS** | `C_TEST:0` — **23/23 files, 101/101 tests** (`6.09s`)          |
| **Client** (`task-7794.log`)                | `vite build` _(placeholder `VITE_LEGAL_*` + `node_modules` junction)_ | **PASS** | `C_BUILD:0` (`3936 modules`, `8.82s`; `monaco` chunk warning)  |
| **Server** (`task-7802.log`)                | `eslint src`                                                          | **PASS** | `S_LINT:0`                                                     |
| **Server** (`task-7802.log`)                | `tsc -p tsconfig.json --noEmit`                                       | **PASS** | `S_TC:0`                                                       |
| **Server** (`task-7802.log`)                | `npm audit --omit=dev` _(with `resend ^6.51.2`)_                      | **PASS** | `S_AUDIT:0` (`found 0 vulnerabilities`)                        |
| **Server** (`task-7802.log`)                | `vitest run`                                                          | **PASS** | `S_TEST:0` — **44/44 files, 142/142 tests** (`5.13s`)          |
| **Server** (`task-7802.log`)                | `tsc -p tsconfig.json`                                                | **PASS** | `S_BUILD:0`                                                    |
| **Worktree** (`task-7802.log` + diff check) | Secret scan across git diff                                           | **PASS** | `SECRET_SCAN=CLEAN`, `DIFF_SECRET_HITS=0`, `UNTRACKED_COUNT=0` |

### B. Directly Verified Live Production Endpoints (`2026-12-30`)

- `khxolzqbchsynbnkefde` `rpc/inspect_schema_requirements`: **`SCHEMA_CHECK_OK=True`**, `HAS_leaderboard_opt_in=True`, `HAS_leaderboard_display_name=True`, `MISSING_COUNT=0`.
- `https://interviewgpt-z7ns.onrender.com/health` -> `HTTP 200` (`ok: true`).
- `https://interviewgpt-z7ns.onrender.com/ready` -> `HTTP 200` (`database: "ok", schema: "ok", redis: "ok"`).
- `https://interviewgpt-z7ns.onrender.com/api/docs` -> `HTTP 404` (`ENABLE_API_DOCS=false`).
- `https://interview-gpt-3i1i.onrender.com/` -> `HTTP 200`, `CSP=True`, `Permissions-Policy=True`, `XFO=DENY`, `assets/index-Bl1pvOrL.js`, `assets/Signup-CF2b_LvH.js` (`SIGNUP_HAS_12_MIN=True`), `assets/Leaderboard-COSTNaWJ.js` (`LB_HAS_ANON=True`).

### C. Historical Recorded Verification Evidence (Pre-`d7d95a04` Reports)

- **Dev Gate A (`PRODUCTION_READINESS_REPORT.md`, 2026-12-29):** Server `45/45` files (`146/146` tests), Client `23/23` (`101/101` tests), staging `ujeqfvuvkaslgymocueo` `18/18` live RLS/grant/leaderboard checks, legal-guard rejection proof (`Production build blocked`). _(Not re-run after this documentation pass.)_
- **Phase 5 Independent Review (`REVIEW_REPORT.md`, 2026-12-18):** `server/src` line coverage `81.76%`, `client/src` `70.73%`; Playwright `a11y.spec.ts` + `userFlows.spec.ts` (`12/12` passed); 600s in-process load soak (`50` concurrent users, `23,273` requests, `0` errors, `p95=2015.45ms` incl. `2000ms` simulated AI, `+9.15 MB` heap delta).
- **Live Gemini Golden Eval (`server/evals/results/golden-eval-report.md`, 2026-12-20):** `gemini-2.5-flash` 3-run eval across 21 answer cases + 4 malformed-output A1 cases: `poor` mean `4.05`, `ok` mean `48.81`, `excellent` mean `94.86`, max spread `5.00` pts (`<= 10.00`).

---

## 3. Known Test Gaps & Unverified Items

1. **Render Dashboard Live Audit (BLOCKED on login):** Live commit SHAs on API (`z7ns`), Worker presence/SHA, and `EMAIL_ENABLED=false` in Render Dashboard remain unverified until signed into Render (`d43eee74`).
2. **Production `pg_constraint` & `column_privileges` Direct Inspection:** Columns (`019`) verified via `inspect_schema_requirements`, but `CHECK` constraints & `authenticated` column grants on `khxolzqbchsynbnkefde` have not been queried directly over SQL due to lack of local DB URI/password.
3. **Live Browser Interactive Smoke Tests (`3i1i`):** HTTP/bundle contents verified; live browser execution of `/login`, `/signup` UI validation form, `/leaderboard` rendering, and zero console/CSP violations on `d7d95a04` paused pending Render session `d43eee74`.
4. **Uncovered Runtime Flows in Unit Suites:**
   - Password reset **completion UI** (missing in `client/src/`).
   - Live Stripe Checkout/Portal/Refund/Dispute webhooks using real Stripe test mode keys (`STRIPE_*` currently paused/empty in dev/prod `.env` files).
   - End-to-end Web Speech API / microphone capture (`VoiceSession.tsx`, `useSpeechRecognition.ts` mocked in jsdom).
   - Redis multi-node pub/sub invalidation and rate-limiter contention against a live Redis server (`staging` has empty `REDIS_URL`, local `server/.env` has `NXDOMAIN`).
   - CI Playwright suite (`userFlows.spec.ts` / `a11y.spec.ts`) re-verification on `d7d95a04` (only Vitest `101/101` + `142/142` ran on `d7d95a04`; Playwright ran historically on `hardening/production-ready`).

---

## 4. Launch Readiness Verdict

- **For Private Beta / Controlled Testing (No Live Payments):** **CONDITIONALLY READY** once Render Dashboard confirms API SHA = `d7d95a04`, Worker status/config, `EMAIL_ENABLED=false`, interactive browser smoke checks pass, and exposed credentials are rotated.
- **For Public Paid Launch (`Stripe Live`):** **`NOT READY` (Gate B Blocked)** until: (1) all P0 items above complete (incl. Supabase Pro + PITR, always-on Worker + `STRIPE_SECRET_KEY`, password reset completion UI, AI hard spend caps, credential rotations), and (2) legal counsel approves DPDP Act age (`18`), Grievance Officer details, GST wording, and end-to-end Stripe test-mode billing verification passes.

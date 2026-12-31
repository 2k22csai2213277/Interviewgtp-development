# InterviewGPT — Production Changelog & Remediation History

**Production Target Repository:** `Vaibhav1930/Interview-GPT` (`old-origin/main`)  
**Target Remediation Commit:** `d7d95a043a8fb722d397b99b71a02f08e9f8331d` (committed & pushed `2026-12-30` from `Interview-GPT-prod-remediation-wt`; 44 files, +1,374 / -554 lines)  
**Predecessor Prod Commit:** `83760497c8114b26d7697b997a3182afb922b327`  
**Development Repo Reference:** `2k22csai2213277/Interviewgtp-development` (`origin/main` @ `c833faf4d1117f9b13148aa59d870ab7f30d51c3`)

---

## 1. Chronological Milestone History (Observed from `git log`)

| Commit (`old-origin/main`)    | Milestone Summary                                                                                                                                                                                                                                                                                                                                                                              |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `b53d59b9` .. `81183ce7`      | **Core Security & Production Hardening (`PR #2`):** Atomic Redis Lua rate limiter (`HybridWindowStore`), `questions_public` free-only filter (`017`), `@sentry/node` v11 & Express 5 zero-vuln upgrade, startup/readiness `schemaCheck.ts` (`018`), `answerEditor` `503` sandbox UX, 3-run Gemini golden eval harness, `VITE_LEGAL_*` prod-build placeholder guard, CI staging live-tests job. |
| `701c1602` .. `1d9163ae`      | **Auth & Performance Hardening:** Eliminated PKCE double-code exchange race in `AuthCallback.tsx`; added CORS preflight caching, `/auth/me` dedupe, leaderboard profile scoping, due-review caching, immutable asset cache headers.                                                                                                                                                            |
| `3e8c9712` .. `cdbefd69`      | **Phases 0–2 UI/Security Foundations:** Locked down `POST /api/questions/refresh-edition` (`403`), scoped/conflict-protected `localStorage` answer drafts, removed `Sync 2026` button, added unified `AppShell`, design tokens, focus-trapped mobile drawer, lazy responsive charts, and `Dashboard` null-sessions guard.                                                                      |
| `9f4ffaa8` .. `afeee548`      | **Phases 3–6 Product Pages:** Overview next-action ordering + active session reuse + non-destructive `abandon`, client/server `questionFormat.ts` classification parity, Mock Room 4-stage flow + connection/refresh recovery, duplicate-free Web Speech hook + clear voice drafts on sign out/deletion.                                                                                       |
| `9d24b067` .. `19e37bf1`      | **Phases 7–8 + Pre-Merge Hardening:** Stripped email leaks from leaderboard, `gemini-2.5-flash` defaults, Retry evaluation UI, Settings Pro billing portal button (`GET /api/stripe/portal`), `.gitattributes` LF normalization, backend leaderboard display-name rules & validation prep.                                                                                                     |
| `3c03f180` .. `67159d80`      | **Deep Teal Theme & CSP Hardening:** Re-themed UI (`PR #3`), extracted inline theme script to `/theme-init.js` for strict `script-src 'self'` CSP compliance.                                                                                                                                                                                                                                  |
| `83760497` _(2026-12-29)_     | **Email Kill Switch (`fix(email)`):** Enforced `config.emailEnabled` check in `mockReportEmail.ts` and `spacedRepetition.ts` across both repos.                                                                                                                                                                                                                                                |
| **`d7d95a04`** _(2026-12-30)_ | **Critical Technical Remediation (`fix(prod)`):** Ported & adapted 44 security, Stripe, AI failover, quota, password policy, leaderboard privacy (`019`), and Render parity fixes to production `Vaibhav1930/Interview-GPT` `main`.                                                                                                                                                            |

---

## 2. Detailed Remediation Checklist (`d7d95a04` Verification)

### A. Backend & Security

1. **Removed Skill-Forgery Analytics `PATCH` Endpoint**
   - _Files:_ `server/src/routes/analytics.ts` (-2), `server/src/controllers/analyticsController.ts`, `server/tests/coverageExpansion.test.ts`.
   - _Risk & Fix:_ Removed `PATCH /api/v1/analytics/skills` (`updateSkill`), which previously let users overwrite their own `user_skills` mastery scores directly; skill mastery now updates exclusively server-side via `upsert_user_skill_atomic` inside `evaluateSessionQuestion()`.
   - _Verification & Status:_ Tested (`404` assertion in `coverageExpansion.test.ts`, full server suite `142/142`); pushed in `d7d95a04` (API SHA pending Render Dashboard check).

2. **Configurable `TRUST_PROXY_HOPS` & Multi-Origin `parseCorsOrigins()`**
   - _Files:_ `server/src/app.ts`, `render.yaml`.
   - _Risk & Fix:_ Replaced hardcoded `trust proxy = 1` with `TRUST_PROXY_HOPS` (`0..10` integer validation, defaulting to `1`) and added comma-separated `parseCorsOrigins()` supporting multi-origin CORS lists cleanly (`maxAge: 7200` preflight cache). Also parallelized `/metrics` queue count queries (`HEAD`).
   - _Verification & Status:_ Covered in `observability.test.ts`, `securityHeadersAndLimits.test.ts`; pushed in `d7d95a04` (live prod proxy hop verification on `z7ns` / dev-2 remains recommended per environment).

3. **Mock Turn Cap (`MAX_MOCK_TURNS=15`) & Quota Refunds**
   - _Files:_ `server/src/routes/mock.ts`, `server/src/controllers/sessionController.ts`, `server/src/services/entitlements.ts`, `server/tests/aiFailoverAndQuota.test.ts`.
   - _Risk & Fix:_ Prevents unbounded AI cost loops inside active mock interviews by rejecting turn `> 15` with `409 MOCK_TURN_LIMIT`, and refunds `mock_sessions_monthly` quota via `refundMockSessionQuota()` (`refund_usage_quota` RPC) if `/mock/start` or `createSession(mode: 'mock')` fails before launch.
   - _Verification & Status:_ Verified in `aiFailoverAndQuota.test.ts` (2/2 tests); pushed in `d7d95a04`.

4. **Improved Account Deletion, Queue Dead-Letter Alerting & Resume Storage Cleanup**
   - _Files:_ `server/src/jobs/accountDeletion.ts`, `server/src/jobs/queue.ts`, `server/src/controllers/resumeController.ts`, `server/src/middleware/authMiddleware.ts`, `server/tests/phase1Hardening.test.ts`.
   - _Risk & Fix:_ `accountDeletion.ts` now aborts before deleting data if customer has `stripeCustomerId`/`stripeSubscriptionId` and worker lacks `STRIPE_SECRET_KEY`, and uses parameterized `.eq()` filters instead of `.or()` string interpolation when cleaning `jobs`. `queue.ts` emits `logger.fatal` + Sentry capture when an `account_deletion` job exhausts retries. `resumeController.ts` deletes uploaded Storage objects if DB row insert fails. `authMiddleware.ts` handles `PGRST116` + `ignoreDuplicates` during profile upsert.
   - _Verification & Status:_ `accountDeletion.test.ts`, `phase1Hardening.test.ts`, `middlewareAndServicesCoverage.test.ts`; pushed in `d7d95a04`.

5. **Voice Route Early `410` & Schema Check Updates**
   - _Files:_ `server/src/routes/voice.ts`, `server/src/services/supabase/schemaCheck.ts`, `server/tests/coverageExpansion.test.ts`, `server/tests/schemaCheck.test.ts`, `server/tests/healthAndShutdown.test.ts`.
   - _Risk & Fix:_ `POST /api/v1/voice/transcribe` immediately returns `410 Gone` without invoking `multer` file parsing. `schemaCheck.ts` now enforces `profiles.leaderboard_opt_in` and `profiles.leaderboard_display_name` at boot and `/ready`.
   - _Verification & Status:_ `schemaCheck.test.ts` (3/3), `coverageExpansion.test.ts`; **live-verified** on prod `/ready` (`200`, `schema: "ok"`) & direct `inspect_schema_requirements` (`MISSING_COUNT=0`) after `019` was run!

---

### B. AI Functionality

1. **Gemini -> OpenAI Failover in Evaluator, Mock Interviewer, and Scorecard**
   - _Files:_ `server/src/services/ai/evaluator.ts`, `server/src/services/ai/mockInterviewer.ts`, `server/src/services/ai/mockScorecard.ts`, `server/tests/aiEvaluationSafety.test.ts`, `server/tests/aiFailoverAndQuota.test.ts`.
   - _Risk & Fix:_ Prevents single-provider outage or rate-limit drops from breaking grading/mocks: when Gemini (`gemini-2.5-flash`) errors or exhausts circuit breaker/retries and `OPENAI_API_KEY` is configured, all three flows transparently fall back to OpenAI (`gpt-4o-mini`) while tracking token usage and preserving rubric validation.
   - _Limitation:_ `services/supabase/topicQuestions.ts` (topic & resume question generation) **still** uses Gemini only without OpenAI failover. Live multi-provider failover depends on `OPENAI_API_KEY` being configured on Render.
   - _Verification & Status:_ Unit-tested in `aiFailoverAndQuota.test.ts` & `aiEvaluationSafety.test.ts` (`44/44` server files pass); pushed in `d7d95a04`.

---

### C. Database & Leaderboard Privacy (`019`)

1. **Migration `019_leaderboard_privacy.sql` + Backend Masking**
   - _Files:_ `supabase/migrations/019_leaderboard_privacy.sql`, `server/src/controllers/analyticsController.ts`, `server/src/routes/auth.ts`, `server/src/types/index.ts`, `server/tests/leaderboardPrivacy.test.ts`, `server/tests/leaderboardDisplayName.test.ts`.
   - _Risk & Fix:_ Stops querying/exposing `full_name` or `email` on `/api/v1/analytics/leaderboard`; queries only `leaderboard_opt_in` and `leaderboard_display_name` with `.limit(2000)` on sessions, returns `"Anonymous candidate"` by default, validates display names (`2..32` chars, trims/collapses whitespace, blocks `@`, blocks reserved words `admin|support|staff|interviewgpt|moderator`), requires display name when opting in, and clears `analytics:leaderboard` cache on opt-in change.
   - _Verification & DB Dependency:_ Migration `019` executed manually on prod `khxolzqbchsynbnkefde` on `2026-12-30`; columns verified present via `inspect_schema_requirements`; constraints & column grants depend on full `019` execution (unqueried directly via Postgres). Note `/leaderboard` frontend bundle `assets/Leaderboard-COSTNaWJ.js` is live on `interview-gpt-3i1i.onrender.com`.

---

### D. Stripe & Payments

1. **`payment_status` Guard, `charge.refunded`, `charge.dispute.created`, & Worker Secret Guard**
   - _Files:_ `server/src/routes/stripe.ts`, `server/src/jobs/accountDeletion.ts`, `render.yaml`, `server/tests/stripe.test.ts`.
   - _Risk & Fix:_ `checkout.session.completed` ignores asynchronous/unpaid sessions (`payment_status` must be `paid` or `no_payment_required`). Full refunds (`charge.refunded`) revoke Pro plan and clear `stripe_subscription_id`; disputes (`charge.dispute.created`) downgrade to `free` and flag `billing_past_due=true` for review. Worker `render.yaml` declares `STRIPE_SECRET_KEY: sync: false`.
   - _Status:_ `stripe.test.ts` (9/9 passed); live Stripe payments intentionally remain unconfigured/paused until Gate B.

---

### E. Email & Resend Hardening

1. **`resend` `^6.51.2`, `escapeEmailHtml()`, & `EMAIL_ENABLED=false` Parity**
   - _Files:_ `server/package.json`, `server/package-lock.json`, `server/src/jobs/spacedRepetition.ts`, `render.yaml`.
   - _Risk & Fix:_ Upgrades `resend` from `^4.1.2` to `^6.51.2` yielding **0 production vulnerabilities** (`npm audit --omit=dev`). Escapes user names and notification strings in `spacedRepetition.ts` (`escapeEmailHtml`) alongside `mockReportEmail.ts` (`escapeHtml`), orders due skills deterministically (`.order("next_review_at")`), preserves `EMAIL_ENABLED=false` kill-switch (verified in `83760497`), and configures `EMAIL_ENABLED: "false"` on both API and Worker in `render.yaml`.
   - _Status:_ Note dev checkout (`Interview-GPT/server/package.json`) still shows `"resend": "^4.1.2"`; prod `d7d95a04` has `^6.51.2`. Live Render dashboard `EMAIL_ENABLED` toggle confirmation requires Render sign-in.

---

### F. Frontend

1. **Leaderboard Privacy UI, 12-Char Password Alignment, Billing Past-Due Alert & Axios Timeout**
   - _Files:_ `client/src/lib/leaderboardPrivacy.ts`, `client/src/pages/Leaderboard.tsx`, `client/src/pages/Settings.tsx`, `client/src/pages/Signup.tsx`, `client/src/services/api.ts`, `client/src/types/index.ts`, `client/src/tests/{appFlows.test.tsx,leaderboardPrivacySettings.test.tsx,phase8Pages.test.tsx}`.
   - _Risk & Fix:_ Added opt-in leaderboard privacy toggle + preview + validation in `Settings.tsx` and anonymous display fallback in `Leaderboard.tsx`. Aligned `Signup.tsx` to `12` chars + complexity (matching backend `MIN_PASSWORD_LENGTH = 12` & Supabase settings). Added `billing_past_due` amber alert banner above `"Manage billing"` in `Settings.tsx`. Added `timeout: 30_000` on Axios `api` client so hanging network calls reject cleanly.
   - _Live Status:_ Live `interview-gpt-3i1i.onrender.com` serves updated bundle `assets/index-Bl1pvOrL.js`, `assets/Signup-CF2b_LvH.js` (`SIGNUP_HAS_12_MIN=True`), and `assets/Leaderboard-COSTNaWJ.js` (`LB_HAS_ANON=True`). _Note:_ Development `origin/main` (`c833faf4`) still has 10-character password validation on FE & BE.

---

### G. Infrastructure, Deployment & Divergence Ledger

- **`render.yaml` Updates (`d7d95a04`):** Kept existing service names (`interviewgpt-api-vaibhav1930`, `interviewgpt-vaibhav1930`, `interviewgpt-worker-vaibhav1930`) to satisfy `configValidation.test.ts`; added `EMAIL_ENABLED: "false"` & `TRUST_PROXY_HOPS: "1"` to API, and `STRIPE_SECRET_KEY: sync: false` & `EMAIL_ENABLED: "false"` to worker.
- **Unverified / Known External Deployment Gaps (Honest Status):**
  1. **Render Commit SHAs, Worker Service Presence & Dashboard `EMAIL_ENABLED=false`:** Could **not** inspect Render Dashboard because session `d43eee74` hit `https://dashboard.render.com/login-next` (no `RENDER_API_KEY` locally). Frontend bundle update proves static site deployed after `d7d95a04`; live `/ready` returns `200`; however **API SHA confirmation, separate Worker existence/deploy, and Render dashboard `EMAIL_ENABLED=false` remain UNVERIFIED live** until Render login completes.
  2. **`render.yaml` vs Live `_headers` / Hostnames:** Live production uses `interview-gpt-3i1i.onrender.com` & `interviewgpt-z7ns.onrender.com`, while `render.yaml` references `interviewgpt-vaibhav1930` / `interviewgpt-api-vaibhav1930` and lacks Google Fonts + `frame-src blob:` present in `client/public/_headers` and `render.staging.yaml`.
  3. **Dev Branch Uncommitted Diff (`Interview-GPT`):** Local workspace `Interview-GPT` holds 47 uncommitted files from prior audit/Gate A work (`legalGuard.ts`, `stagingIsolation.test.ts`, `ci.yml` comment update, `PRODUCTION_READINESS_REPORT.md`, etc.) not yet committed to `origin/main` (`c833faf4`).

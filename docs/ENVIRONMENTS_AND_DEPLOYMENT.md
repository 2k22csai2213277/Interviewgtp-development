# InterviewGPT — Environments & Deployment Guide

**Last Verified:** 2026-12-30  
**Security Note:** Zero credential values, tokens, keys, or connection strings appear in this document.

---

## 1. Environment Separation Matrix

| Dimension                  | **Production (`old-origin`)**                                                  | **Development / Staging (`origin`)**                                                          |
| :------------------------- | :----------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **GitHub Repository**      | `Vaibhav1930/Interview-GPT`                                                    | `2k22csai2213277/Interviewgtp-development`                                                    |
| **Remote Name & Auth URL** | `old-origin` -> `https://Vaibhav1930@github.com/Vaibhav1930/Interview-GPT.git` | `origin` -> `https://2k22csai2213277@github.com/2k22csai2213277/Interviewgtp-development.git` |
| **Latest Pushed Commit**   | `d7d95a043a8fb722d397b99b71a02f08e9f8331d` (`main`)                            | `c833faf4d1117f9b13148aa59d870ab7f30d51c3` (`main`) _(+47 uncommitted local files)_           |
| **Live Frontend URL**      | `https://interview-gpt-3i1i.onrender.com`                                      | `https://interviewgtp-development-1.onrender.com`                                             |
| **Live Backend API URL**   | `https://interviewgpt-z7ns.onrender.com`                                       | `https://interviewgtp-development-2.onrender.com`                                             |
| **Render Blueprint File**  | `render.yaml`                                                                  | `render.staging.yaml`                                                                         |
| **Supabase Project Ref**   | `khxolzqbchsynbnkefde`                                                         | `ujeqfvuvkaslgymocueo`                                                                        |
| **Supabase Migrations**    | `001`–`019` (`019` applied manually `2026-12-30`)                              | `001`–`019` (`019` applied earlier to staging)                                                |
| **`ENABLE_API_DOCS`**      | `"false"` (verified live `/api/docs` returns `404`)                            | `"true"` in `render.staging.yaml`                                                             |
| **`EMAIL_ENABLED`**        | `"false"` in `render.yaml` _(live Render env unverified)_                      | `"false"` in `render.staging.yaml` & `.env.staging`                                           |
| **`CODE_EXEC_PROVIDER`**   | `disabled` (`render.yaml`)                                                     | `disabled` (`render.staging.yaml`, `.env.staging`); local `.env` uses `piston`                |

---

## 2. Live Service Health & HTTP Security Verification (`2026-12-30`)

Observed directly via HTTPS probes:

- **Production Backend (`https://interviewgpt-z7ns.onrender.com`):**
  - `GET /health` -> `HTTP 200` `{"ok":true,"service":"interviewgpt-server"}`
  - `GET /ready` -> `HTTP 200` `{"ok":true,"checks":{"database":"ok","schema":"ok","redis":"ok"}}` _(proves DB connectivity, Redis ping, and all 14 tables / 1 view / 13 columns / 11 RPCs including `019`)_
  - `GET /api/docs` -> `HTTP 404`
- **Production Frontend (`https://interview-gpt-3i1i.onrender.com`):**
  - `GET /`, `/login`, `/signup`, `/leaderboard`, `/theme-init.js` -> `HTTP 200`
  - Headers observed: `Content-Security-Policy` (`True`), `Permissions-Policy` (`True`), `X-Frame-Options: DENY`
  - Bundle live: `assets/index-Bl1pvOrL.js`, `assets/Signup-CF2b_LvH.js` (12-char min verified), `assets/Leaderboard-COSTNaWJ.js` (`Anonymous candidate` fallback verified).
- **Development Backend (`https://interviewgtp-development-2.onrender.com`):**
  - `GET /health` -> `HTTP 200`; `GET /ready` -> `HTTP 200` `{"ok":true,"checks":{"database":"ok","schema":"ok","redis":"ok"}}`
- **Development Frontend (`https://interviewgtp-development-1.onrender.com`):**
  - `GET /` -> `HTTP 200` (`Content-Security-Policy` `True`, `Permissions-Policy` `True`, `X-Frame-Options: DENY`).
- **Render Dashboard Unverified Items (`d43eee74` blocked on login):** Exact live API/Worker commit SHAs, whether a separate production Worker service is running on Render, and live dashboard `EMAIL_ENABLED=false` values require Render Dashboard sign-in.

---

## 3. Git Worktree & Multi-Account Credential Isolation

To keep two GitHub accounts cleanly separated without credential leaks or branch cross-contamination:

1. Windows Credential Manager (`credential.helper manager`) holds separate account-scoped entries:
   - `git:https://github.com` (`Vaibhav1930`) — matched because `old-origin` URL embeds `Vaibhav1930@github.com`
   - `git:https://2k22csai2213277@github.com` (`2k22csai2213277`) — matched because `origin` URL embeds `2k22csai2213277@github.com`
2. Two clean checkouts prevent cross-pushing dev work to prod:
   - Dev workspace: `C:\Users\vaibh\.gemini\antigravity\scratch\Interview-GPT` (`main`, tracks `origin/main`)
   - Isolated prod worktree: `C:\Users\vaibh\.gemini\antigravity\scratch\Interview-GPT-prod-remediation-wt` (detached HEAD `d7d95a04`, pushed strictly via `git push old-origin HEAD:main`).
3. **Rule:** Never run `git push` without specifying the explicit remote (`old-origin` vs `origin`), never force-push, and verify `SUPABASE_URL` ref before any test or script (`client/vite.config.ts` & `stagingIsolation.test.ts` block production refs inside staging mode).

---

## 4. Required Environment Variables (Names Only)

### Backend API Service (`server/src/config.ts`, `{ role: "api" }`)

- **Core & Auth:** `NODE_ENV`, `PORT`, `CORS_ORIGIN` (required non-localhost in prod), `TRUST_PROXY_HOPS` (`0..10`), `SUPABASE_URL` (required non-localhost), `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` _(optional when JWKS reachable)_, `ALLOW_UNVERIFIED_SIGNUP` _(forced false in prod)_, `TURNSTILE_ENABLED`, `TURNSTILE_SECRET_KEY`.
- **AI Providers:** `GEMINI_API_KEY` or `OPENAI_API_KEY` _(at least one required in prod)_, `GEMINI_MODEL` (`gemini-2.5-flash`), `GEMINI_SCORECARD_MODEL`, `OPENAI_MODEL` (`gpt-4o-mini`), `OPENAI_SCORECARD_MODEL`, `OPENAI_EMBEDDING_MODEL`, `AI_REQUEST_TIMEOUT_MS`.
- **Cache, Metrics & Logging:** `REDIS_URL`, `SENTRY_DSN`, `METRICS_TOKEN`, `ENABLE_API_DOCS`, `LOG_LEVEL`, `LOG_FULL_EVAL_ANSWER_TEXT`.
- **Billing (paired when `STRIPE_SECRET_KEY` is set):** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`.
- **Email & Sandbox:** `EMAIL_ENABLED` (`"false"`), `RESEND_API_KEY` _(required if `EMAIL_ENABLED=true`)_, `RESEND_FROM_EMAIL`, `CODE_EXEC_PROVIDER` (`disabled`|`judge0`|`piston`), `CODE_EXEC_URL`, `CODE_EXEC_API_KEY`, `CODE_EXEC_TIMEOUT_MS`, `CODE_EXEC_MAX_CONCURRENT`.

### Background Worker Service (`server/src/worker.ts`, `{ role: "worker" }`)

- Required: `NODE_ENV`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` or `OPENAI_API_KEY`, `GEMINI_MODEL`, `OPENAI_MODEL`, `REDIS_URL`, `EMAIL_ENABLED`, `RESEND_API_KEY` _(if `EMAIL_ENABLED=true`)_, `RESEND_FROM_EMAIL`, **`STRIPE_SECRET_KEY`** _(required by `accountDeletion.ts` when cancelling Pro subscriptions)_, `SENTRY_DSN`, `SPACED_REPETITION_JOB_ENABLED`, `SPACED_REPETITION_JOB_INTERVAL_MS`, `CODE_EXEC_PROVIDER`. _(Note: `CORS_ORIGIN` and `STRIPE_WEBHOOK_SECRET` are NOT needed on worker.)_

### Frontend Static Site (`client/`)

- **Build/Runtime (`VITE_*`):** `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_STRIPE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`, `VITE_CODE_EXEC_ENABLED`, `VITE_SOURCEMAPS`.
- **Mandatory Non-Placeholder Legal Variables (enforced at `vite build` in production mode):** `VITE_LEGAL_COMPANY_NAME`, `VITE_LEGAL_SUPPORT_EMAIL`, `VITE_LEGAL_JURISDICTION`, `VITE_LEGAL_MAILING_ADDRESS`, `VITE_LEGAL_EFFECTIVE_DATE`, `VITE_LEGAL_REFUND_WINDOW`.

### GitHub Actions `staging` Environment Secrets

`STAGING_SUPABASE_URL`, `PROD_SUPABASE_URL`, `STAGING_SUPABASE_SERVICE_ROLE_KEY`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_API_URL`, `STAGING_GEMINI_API_KEY`, `STAGING_OPENAI_API_KEY`.

---

## 5. Safe Deployment Sequence & Rollback Procedure

### Mandatory Order (Because `schemaCheck.ts` Runs at Boot)

1. **Database Backup First:** Verify Supabase PITR / take manual snapshot before DDL.
2. **Apply Additive SQL Migrations First:** Run pending `supabase/migrations/*.sql` on target Supabase project (`khxolzqbchsynbnkefde` or `ujeqfvuvkaslgymocueo`) and confirm `inspect_schema_requirements` passes.
3. **Push to Target Branch (`autoDeployTrigger: commit`):** Deploy Worker + API + Static Site to Render.
4. **Verify Post-Deploy:**
   - Render Dashboard commit SHA matches across API, Worker, Static Site.
   - `EMAIL_ENABLED=false` verified on API & Worker.
   - `/health` = `200`, `/ready` = `200` (`database: "ok"`, `schema: "ok"`, `redis: "ok"`), `/api/docs` = `404`.
   - Frontend `/login`, `/signup`, `/leaderboard` render with zero CSP/console errors.

### Rollback Plan

- **Frontend / API / Worker:** Roll back via Render Dashboard -> `Rollback to previous deploy` (instant image/asset restore) or revert commit on `main`. Because migrations `001`–`019` are strictly additive/backward-compatible (`019` defaults to `false`/`null` without removing old columns), previous code `83760497` continues working cleanly even after `019` is applied.
- **Database:** Never drop `019` columns blindly if user data exists; restore via Supabase PITR / pre-migration snapshot only when recovering from destructive data errors.

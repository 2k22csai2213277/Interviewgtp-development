# InterviewGPT

Production-hardened AI interview preparation platform with adaptive mock interviews, rubric-scored technical & behavioral feedback, sandboxed multi-language code execution, analytics, and Stripe Pro subscriptions.

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (React + Vite SPA)"] -->|PKCE Auth| SupabaseAuth["Supabase Auth & Postgres + RLS"]
  User -->|REST + SSE JSON| API["Express API Server (Node 22)"]
  API -->|service_role| SupabaseAuth
  API -->|Resilient Retry + Circuit Breaker| AI["Gemini / OpenAI APIs"]
  API -->|Judge0 / Piston HTTP| CodeSandbox["External Code Sandbox"]
  API -->|Checkout & Portal| Stripe["Stripe Billing"]
  Stripe -->|Signed Webhook| API
  API -->|Jobs & Locks| Redis["Redis / Postgres Jobs"]
  Worker["Background Worker (worker.ts)"] -->|Advisory / Redis Locks| Redis
  Worker -->|Emails| Resend["Resend SMTP API"]
  Worker -->|AI Scorecards / Retention| SupabaseAuth
```

### Repository Layout

- `client/`: React 18 + Vite 5 + TypeScript + Tailwind CSS + Monaco Editor (self-hosted workers) + React Query + Zustand UI state.
- `server/`: Express + TypeScript API (`src/index.ts`) and dedicated background job worker (`src/worker.ts`) with Zod config validation, Pino structured logging, and Sentry error reporting.
- `supabase/migrations/`: Forward SQL schema and RLS security hardening migrations (`001_*` through `018_*`, plus unapplied draft `019_leaderboard_privacy.sql`).
- `render.yaml`: Multi-service deployment topology (API web service, background worker service, static frontend).

## Local Setup

### Prerequisites

- Node.js 22 LTS (`.node-version`)
- Supabase project (or local Postgres instance with `supabase/migrations/*.sql` applied)
- Optional: Redis for distributed worker locks/queues, Stripe CLI for webhook testing, Judge0/Piston URL for code execution

### Installation & Running

```bash
# 1. Copy environment templates and fill placeholder values
cp server/.env.example server/.env
cp client/.env.example client/.env

# 2. Install dependencies
npm ci --prefix server
npm ci --prefix client

# 3. Apply SQL migrations to your database strictly in numeric order (001 -> 018; 019 is optional draft)
#    e.g. supabase db push or psql against your database

# 4. Run API, Worker, and Frontend dev servers
npm --prefix server run dev
npm --prefix server run worker:dev
npm --prefix client run dev
```

## Environment Variables

### Client (`client/.env`)

| Variable                     | Required | Default                 | Description                                                        |
| ---------------------------- | -------- | ----------------------- | ------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`          | Yes      | —                       | Supabase project HTTPS URL                                         |
| `VITE_SUPABASE_ANON_KEY`     | Yes      | —                       | Public Supabase anon/publishable key                               |
| `VITE_API_URL`               | Yes      | `http://localhost:4000` | Base URL of the Express API                                        |
| `VITE_SENTRY_DSN`            | No       | `""`                    | Sentry browser DSN (`ErrorBoundary` capture)                       |
| `VITE_CODE_EXEC_ENABLED`     | No       | `false`                 | Toggle coding-execution marketing on `Landing` (`true` \| `false`) |
| `VITE_LEGAL_COMPANY_NAME`    | Prod     | `[COMPANY LEGAL NAME]`  | Legal operator entity (non-placeholder required in prod builds)    |
| `VITE_LEGAL_SUPPORT_EMAIL`   | Prod     | `[SUPPORT EMAIL]`       | Support/privacy contact email (non-placeholder required in prod)   |
| `VITE_LEGAL_JURISDICTION`    | Prod     | `[JURISDICTION]`        | Governing law jurisdiction (non-placeholder required in prod)      |
| `VITE_LEGAL_MAILING_ADDRESS` | Prod     | `[MAILING ADDRESS]`     | Legal mailing address (non-placeholder required in prod)           |
| `VITE_LEGAL_EFFECTIVE_DATE`  | Prod     | `[EFFECTIVE DATE]`      | Legal effective date (non-placeholder required in prod)            |
| `VITE_LEGAL_REFUND_WINDOW`   | Prod     | `[REFUND WINDOW...]`    | Refund eligibility window (non-placeholder required in prod)       |

### Server (`server/.env`)

| Variable                            | Required   | Role         | Default                                | Description                                                       |
| ----------------------------------- | ---------- | ------------ | -------------------------------------- | ----------------------------------------------------------------- |
| `PORT`                              | No         | API          | `4000`                                 | API listening port                                                |
| `NODE_ENV`                          | Yes        | API & Worker | `development`                          | `development` \| `test` \| `production`                           |
| `CORS_ORIGIN`                       | Prod       | API          | `http://localhost:5173`                | Comma-separated allowed browser origins (not needed on Worker)    |
| `TRUST_PROXY_HOPS`                  | No         | API          | `1`                                    | Reverse proxy hops for `req.ip` (tune behind Cloudflare/Render)   |
| `SUPABASE_URL`                      | Yes        | API & Worker | —                                      | Supabase URL (no `localhost` in prod)                             |
| `SUPABASE_SERVICE_ROLE_KEY`         | Yes        | API & Worker | —                                      | Server-side Supabase key (never exposed to browser)               |
| `SUPABASE_JWT_SECRET`               | Optional   | API          | `""`                                   | Supabase HS256 JWT secret (uses JWKS if unset)                    |
| `ALLOW_UNVERIFIED_SIGNUP`           | No         | API          | `false`                                | Dev-only instant confirmation toggle (blocked in prod)            |
| `TURNSTILE_ENABLED`                 | No         | API          | `false`                                | Require Cloudflare Turnstile captcha token on signup              |
| `TURNSTILE_SECRET_KEY`              | If enabled | API          | `""`                                   | Cloudflare Turnstile secret key                                   |
| `GEMINI_API_KEY`                    | AI         | API & Worker | `""`                                   | Google Gemini API key (Gemini or OpenAI required in prod)         |
| `GEMINI_MODEL`                      | No         | API & Worker | `gemini-2.5-flash`                     | Evaluator / mock interviewer Gemini model                         |
| `GEMINI_SCORECARD_MODEL`            | No         | API & Worker | `gemini-2.5-flash`                     | Mock scorecard generator Gemini model                             |
| `OPENAI_API_KEY`                    | AI         | API & Worker | `""`                                   | OpenAI API key                                                    |
| `OPENAI_MODEL`                      | No         | API & Worker | `gpt-4o-mini`                          | Evaluator OpenAI model                                            |
| `OPENAI_SCORECARD_MODEL`            | No         | API & Worker | `gpt-4o-mini`                          | Mock scorecard generator OpenAI model                             |
| `OPENAI_EMBEDDING_MODEL`            | No         | API & Worker | `text-embedding-3-small`               | Vector embedding model                                            |
| `AI_REQUEST_TIMEOUT_MS`             | No         | API & Worker | `20000`                                | Upstream AI request timeout (`AbortSignal.timeout`)               |
| `REDIS_URL`                         | No         | API & Worker | `""`                                   | Optional Redis URI for queues, locks, and distributed limits      |
| `STRIPE_SECRET_KEY`                 | Billing    | API & Worker | `""`                                   | Stripe secret API key (required by API checkout & Worker deletes) |
| `STRIPE_WEBHOOK_SECRET`             | If billing | API          | `""`                                   | Stripe signing secret (`whsec_...`)                               |
| `STRIPE_PRO_MONTHLY_PRICE_ID`       | If billing | API          | `""`                                   | Server-enforced monthly Pro price ID                              |
| `STRIPE_PRO_ANNUAL_PRICE_ID`        | If billing | API          | `""`                                   | Server-enforced annual Pro price ID                               |
| `EMAIL_ENABLED`                     | No         | Worker / API | `false`                                | Gates all outbound Resend emails (requires `RESEND_API_KEY`)      |
| `RESEND_API_KEY`                    | If email   | API & Worker | `""`                                   | Resend transactional email key                                    |
| `RESEND_FROM_EMAIL`                 | No         | API & Worker | `InterviewGPT <onboarding@resend.dev>` | Outbound email sender address                                     |
| `SENTRY_DSN`                        | No         | API & Worker | `""`                                   | Sentry server/worker DSN                                          |
| `METRICS_TOKEN`                     | No         | API          | `""`                                   | Bearer token guarding `/metrics` Prometheus endpoint              |
| `ENABLE_API_DOCS`                   | No         | API          | `false`                                | Serve `/api/docs` Swagger UI in production when `true`            |
| `CODE_EXEC_PROVIDER`                | No         | API          | `disabled`                             | `disabled` \| `judge0` \| `piston`                                |
| `CODE_EXEC_URL`                     | If enabled | API          | `""`                                   | Sandbox API URL                                                   |
| `CODE_EXEC_API_KEY`                 | Optional   | API          | `""`                                   | Sandbox API key header                                            |
| `CODE_EXEC_TIMEOUT_MS`              | No         | API          | `10000`                                | External sandbox execution timeout (ms)                           |
| `CODE_EXEC_MAX_CONCURRENT`          | No         | API          | `5`                                    | Max concurrent sandbox requests                                   |
| `SPACED_REPETITION_JOB_ENABLED`     | No         | Worker       | `true`                                 | Enable scheduled spaced-repetition reminder loop                  |
| `SPACED_REPETITION_JOB_INTERVAL_MS` | No         | Worker       | `3600000`                              | Worker tick interval in milliseconds                              |
| `LOG_FULL_EVAL_ANSWER_TEXT`         | No         | API          | `false`                                | Store raw answer text vs SHA-256 hash in `ai_evaluation_logs`     |

## Available Scripts

### Server (`server/`)

- `npm run dev`: Start hot-reloading Express API (`tsx watch src/index.ts`)
- `npm run worker:dev`: Start background worker loop (`tsx watch src/worker.ts`)
- `npm run build` / `npm run typecheck`: Compile TypeScript to `dist/`
- `npm test`: Run Vitest backend & security test suite
- `npm run eval`: Run 21-case AI grading golden-set consistency check (`--dry-run` or live)

### Client (`client/`)

- `npm run dev`: Start Vite dev server
- `npm run build`: Type-check + production bundle with hidden Sentry sourcemaps
- `npm run lint`: Run ESLint (`typescript-eslint` + `eslint-plugin-jsx-a11y`)
- `npm run typecheck`: Run `tsc --noEmit`
- `npm test`: Run Vitest + React Testing Library + MSW integration tests
- `npx playwright test`: Run Playwright E2E and `@axe-core/playwright` audits

## Security Model

- **Zero Host Code Execution**: Untrusted user code never spawns `child_process` on the API server; execution delegates only to an isolated external sandbox (`Judge0Executor` / `PistonExecutor`) or returns `503` when `CODE_EXEC_PROVIDER=disabled`.
- **PostgreSQL Row Level Security (RLS)**: Sensitive columns (`profiles.plan`, `stripe_customer_id`, `streak_days`, `expected_answer`, `evaluations`, `sessions.overall_score`, `ai_evaluation_logs`) are locked down against authenticated client writes/reads via `003_security_hardening.sql` and atomic RPCs.
- **Direct PKCE Auth & Server JWT Checks**: Browser signs in directly against Supabase Auth (`flowType: "pkce"`); server verifies `iss`, `aud`, `role`, short cache TTL, logout revocation, and explicit entitlements/quotas (`009_entitlements_usage_counters.sql`).
- **Stripe Server Mapping & Idempotency**: Server ignores client-supplied `priceId` values, validates redirect origins against `CORS_ORIGIN`, verifies webhook signatures, and records processed event IDs in `stripe_events`.
- **Privacy & AI Safety**: Prompt-injection normalization recomputes scores from `rubric_breakdown`, resume PII is stripped prior to shared persistence, `ai_evaluation_logs` hashes answers by default and purges rows after 30 days, and PDF uploads verify `%PDF-` magic bytes with page/size caps.
- **Distributed Rate Limiting & Fallback Scope**: API rate limiters (`HybridWindowStore`) use a single atomic Redis Lua script (`INCR` + conditional `PEXPIRE` + `PTTL`) when `REDIS_URL` is configured. Without Redis, the in-memory `Map` fallback is strictly **per-instance** and does not share counters across horizontal API replicas.

## Deployment

- Uses `render.yaml` (`plan: starter` for always-on API & worker without cold starts, static frontend with explicit CSP/HSTS headers, and automatic PR preview environments) alongside `render.staging.yaml` for isolated staging deployments.
- **Database Migrations (Supabase CLI)**: `supabase/config.toml` tracks ordered SQL migrations under `supabase/migrations/`. Push migrations cleanly via `supabase db push` before rolling API/worker instances (or paste the consolidated bundle in SQL Editor when hosted). Both the API and worker run `assertRequiredSchema()` on startup (and `/ready` verifies it live) to fail fast on schema drift without printing secrets.
- Configure Sentry release source-map upload from `client/dist/assets/*.map` (emitted with `sourcemap: "hidden"`).

### Supabase Backups & Point-in-Time Recovery (PITR)

- **Production Tier & PITR**: Enable Supabase Pro (or higher) with daily automated snapshots and the Point-in-Time Recovery (PITR) add-on so WAL logs allow second-level recovery.
- **Pre-Migration Safety**: Take an on-demand Supabase physical backup/snapshot before applying any schema migration in production.
- **Monthly Restore Drill**: Restore the latest snapshot or PITR timestamp into a separate staging Supabase project (`render.staging.yaml`) once per month and run `supabase/tests/rls_verification.sql` to verify data integrity and RLS posture.

## Operations Runbook

- **Boot failure (`Invalid or missing configuration keys`)**: Check Render/host environment variables against `server/src/config.ts` (Stripe vars must all be set together if `STRIPE_SECRET_KEY` is provided; at least one AI key and non-localhost Supabase/CORS URLs are required in production).
- **Code runner returning `503`**: Verify `CODE_EXEC_PROVIDER` is `judge0` or `piston` and `CODE_EXEC_URL` responds healthily.
- **Webhook failures or duplicate billing states**: Inspect `stripe_events` and worker logs (`requestId` / structured Pino JSON logs with redacted credentials).
- **Database recovery / rollback**: Forward-only migrations are protected by transaction/idempotency guards; perform a Supabase PITR or snapshot restore before rolling application code back across schema-breaking versions.

## Launch Checklist

1. **Apply Migrations (`001`–`018`)**: Take a Supabase snapshot first, then run `supabase db push` or paste `supabase/apply_migrations_013_to_018.sql` (if upgrading from `012`) / `supabase/apply_migrations_002_to_018.sql` (after `001`) into the SQL Editor **before** deploying the updated API and worker code.
2. **Verify Per-Service Environment Variables (`render.yaml` / `render.staging.yaml`)**:
   - **API**: `NODE_ENV=production`, `CORS_ORIGIN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `GEMINI_API_KEY` or `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`, `REDIS_URL`, `RESEND_API_KEY` (if `EMAIL_ENABLED=true`), `SENTRY_DSN`, `METRICS_TOKEN`, `CODE_EXEC_PROVIDER=disabled`.
   - **Worker**: `NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` or `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `REDIS_URL`, `RESEND_API_KEY`, `EMAIL_ENABLED`, `SENTRY_DSN`, `CODE_EXEC_PROVIDER=disabled`.
   - **Client**: `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_STRIPE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`, and non-placeholder `VITE_LEGAL_COMPANY_NAME`, `VITE_LEGAL_SUPPORT_EMAIL`, `VITE_LEGAL_JURISDICTION`, `VITE_LEGAL_MAILING_ADDRESS`, `VITE_LEGAL_EFFECTIVE_DATE`, `VITE_LEGAL_REFUND_WINDOW`.
3. **Configure Stripe Webhook**: Point `https://<api-domain>/api/v1/stripe/webhook` to `checkout.session.completed`, `customer.subscription.{created,updated,deleted}`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, and `charge.dispute.created`, and store its `whsec_...` signing secret as `STRIPE_WEBHOOK_SECRET`.
4. **Health & Schema Probes**: Confirm Render `healthCheckPath: /health` is green, `/ready` returns `200` (`database: "ok"`, `schema: "ok"`), and `/api/docs` returns `404` (`ENABLE_API_DOCS=false`).
5. **Backups & Staging Verification**: Confirm Supabase daily backups + PITR are active and execute the GitHub Actions `Staging Live Verification Suite` before opening public traffic.

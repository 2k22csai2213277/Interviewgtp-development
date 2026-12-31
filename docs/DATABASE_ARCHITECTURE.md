# InterviewGPT — Database Architecture & Security Schema

**Engine:** PostgreSQL 15+ (Supabase Managed Postgres; CI runs `pgvector/pgvector:pg16`)  
**Extensions Enabled:** `"uuid-ossp"`, `"vector"` (`pgvector`)  
**Storage Bucket:** `resumes` (`public: false`, `file_size_limit: 10485760` [10 MB], `allowed_mime_types: ['application/pdf']`)  
**Realtime Publication:** `supabase_realtime` includes `public.evaluations` (`001_initial_schema.sql`)

---

## 1. Supabase Configuration & Database Access Pattern

- **Local CLI config (`supabase/config.toml`):** Sets `project_id = "interviewgpt"`, Postgres `major_version = 15`, PostgREST `schemas = ["public", "graphql_public"]`, `max_rows = 1000`, and seed file `./seed.sql`.
- **Backend Access Pattern (`server/src/services/supabase/client.ts`):**
  - The Express API and Worker connect exclusively using `SUPABASE_SERVICE_ROLE_KEY` via PostgREST/RPC (`supabase` singleton with resilient GET/HEAD retry + 4.5s attempt timeout) and `createSupabaseAuthClient()` for Auth Admin operations.
  - Because `service_role` bypasses standard client RLS, application code enforces ownership in **repository/controller queries** (`user_id` scoping + `findOwned*` helpers in `server/src/repositories/{session,evaluation,resume}Repository.ts`).
  - Browser clients (`client/src/lib/supabase.ts`) hold the public anon/publishable key and authenticate via PKCE (`flowType: "pkce"`). Direct PostgREST table mutations by `authenticated` or `anon` are aggressively restricted by `003_security_hardening.sql` and `019_leaderboard_privacy.sql`.

---

## 2. Tables, Columns, Relationships & Constraints

### Summary of All 14 Base Tables + 1 Security View

| Table / View                           | Primary Key                     | Key Foreign Keys (`ON DELETE`)                                                                                                             | Purpose                                                                                                                                                           |
| :------------------------------------- | :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.profiles`                      | `id uuid`                       | `id -> auth.users(id) CASCADE`                                                                                                             | User identity, plan tier, Stripe IDs, streak, TZ, deletion flag, leaderboard privacy                                                                              |
| `public.categories`                    | `id uuid`                       | —                                                                                                                                          | Interview question categories (`technical`, `behavioral`, `hr`, `domain`)                                                                                         |
| `public.questions`                     | `id uuid`                       | `category_id -> categories CASCADE`; `owner_user_id -> profiles CASCADE`; `session_id -> sessions CASCADE`                                 | Public curated questions + private per-mock generated questions + pgvector `embedding(1536)`                                                                      |
| `public.questions_public` _(View)_     | —                               | View on `public.questions`                                                                                                                 | `security_barrier=true` view returning ONLY `is_published=true AND is_premium=false` without `expected_answer`, `model_answer_summary`, or `embedding` (`017`)    |
| `public.sessions`                      | `id uuid`                       | `user_id -> profiles CASCADE`; `category_id -> categories NO ACTION`                                                                       | Practice/mock/voice/code/timed sessions (`active`, `completed`, `abandoned`) + JSON metadata                                                                      |
| `public.session_questions`             | `id uuid`                       | `session_id -> sessions CASCADE`; `question_id -> questions NO ACTION`                                                                     | Ordered questions inside a session, submitted text/voice/code answers, elapsed secs, hints                                                                        |
| `public.evaluations`                   | `id uuid`                       | `session_question_id -> session_questions CASCADE` (`UNIQUE`); `user_id -> profiles CASCADE` (`016`); `question_id -> questions NO ACTION` | Rubric scores (`0..100` or `NULL`), `completed`/`failed`, feedback, suggestions, similarity, model                                                                |
| `public.user_skills`                   | `id uuid`                       | `user_id -> profiles CASCADE` (`016`)                                                                                                      | Per-user topic mastery (`UNIQUE (user_id, topic)`), spaced-repetition `next_review_at` & `ease_factor`                                                            |
| `public.resumes`                       | `id uuid`                       | `user_id -> profiles CASCADE`                                                                                                              | Uploaded resume PDF metadata, Storage `file_url`, extracted skills, generated question IDs                                                                        |
| `public.mock_messages`                 | `id uuid`                       | `session_id -> sessions CASCADE`; `user_id -> profiles CASCADE`                                                                            | Turn-by-turn mock conversation log (`role IN ('assistant','user')`, `content <= 10000` chars)                                                                     |
| `public.notifications`                 | `id uuid`                       | `user_id -> profiles CASCADE`                                                                                                              | Spaced-repetition in-app notifications (`read_at` markable by owner)                                                                                              |
| `public.usage_counters`                | `(user_id, metric, period_key)` | `user_id -> profiles CASCADE`                                                                                                              | Quota counters (`evaluations_daily`, `mock_sessions_monthly`) + `tokens_used`                                                                                     |
| `public.stripe_events`                 | `id text`                       | —                                                                                                                                          | Stripe webhook two-phase idempotency & stale-lock reclaim (`processing`, `done`, `failed`)                                                                        |
| `public.jobs`                          | `id uuid`                       | — (unique `idempotency_key`)                                                                                                               | Durable background queue (`mock_completion`, `account_deletion`), max 5 attempts                                                                                  |
| `public.worker_locks`                  | `lock_key text`                 | —                                                                                                                                          | Postgres distributed lease fallback when Redis is unavailable                                                                                                     |
| `public.ai_evaluation_logs`            | `id uuid`                       | `user_id -> profiles CASCADE` (`016`); `session_question_id SET NULL`; `question_id SET NULL`                                              | Audit/debug trace (SHA-256 answer hashes by default, 30-day worker purge)                                                                                         |
| `public.leaderboard_weekly` _(Legacy)_ | `id uuid`                       | `user_id -> profiles CASCADE` (`016`)                                                                                                      | Legacy weekly leaderboard table; **not read** by `/api/analytics/leaderboard` (computed dynamically from `sessions` + `profiles`), cleaned up on account deletion |

### Detailed Column Highlights (`public.profiles`)

Added across `001`, `004`, `007`, `008`, `014`, `016`, `019`:

- Core identity: `id`, `email`, `full_name`, `avatar_url`, `created_at`, `updated_at`.
- Preferences: `onboarding_complete`, `target_companies text[]`, `target_role`, `experience_level check ('fresher'|'junior'|'mid'|'senior')`, `timezone` (`DEFAULT 'UTC'`, `007`), `spaced_repetition_reminders_enabled` (`DEFAULT false`, `008`), `spaced_repetition_last_notified_at` (`008`).
- Sensitive billing/streak/deletion (protected by trigger + column REVOKE): `plan ('free'|'pro'|'enterprise')`, `billing_past_due boolean DEFAULT false` (`004`), `stripe_customer_id`, `stripe_subscription_id`, `last_stripe_event_at bigint` (`014`), `streak_days`, `last_active_date`, `deletion_requested_at timestamptz` (`016`).
- Leaderboard privacy (`019`): `leaderboard_opt_in boolean not null default false`, `leaderboard_display_name text null`.

---

## 3. Indexes & Performance Optimization (`001`, `002`, `005`, `006`, `008`, `011`)

- **`questions`:** `idx_questions_category`, `idx_questions_difficulty`, `idx_questions_company_tags` (`GIN`), `idx_questions_tags` (`GIN`), `idx_questions_embedding` (`ivfflat vector_cosine_ops, lists=100`), `idx_questions_edition_year` (`002`), `idx_questions_owner_session` partial `(owner_user_id, session_id) WHERE owner_user_id IS NOT NULL` (`006`), `idx_questions_published_created` partial `(created_at DESC) WHERE is_published = true` (`011`), `idx_questions_published_diff_created` partial `(difficulty, created_at DESC) WHERE is_published = true` (`011`).
- **`sessions`:** `idx_sessions_user`, `idx_sessions_status(user_id, status)`, `idx_sessions_user_started(user_id, started_at DESC)` (`011`).
- **`session_questions`:** `idx_session_questions_session(session_id, order_index)`.
- **`evaluations`:** `idx_evaluations_user(user_id)`, `idx_evaluations_user_status_created(user_id, status, created_at DESC)` (`011`).
- **`user_skills`:** `UNIQUE(user_id, topic)`, `idx_user_skills_review(user_id, next_review_at)`.
- **`mock_messages`:** `idx_mock_messages_session_turn(session_id, turn_index, created_at)` (`006`).
- **`jobs`:** `idx_jobs_queue_status_run_after(queue, status, run_after)` (`005`), unique `idempotency_key`.
- **`notifications`:** `idx_notifications_user_unread(user_id, read_at, created_at DESC)` (`008`).
- **`resumes`, `ai_evaluation_logs`, `leaderboard_weekly`:** `idx_resumes_user`, `idx_ai_logs_user_created(user_id, created_at DESC)`, `idx_leaderboard_week`, `idx_leaderboard_week_score(week_start, total_score DESC)`.

---

## 4. Row Level Security (RLS), Grants & Sensitive Column Protection

All 14 tables have `ENABLE ROW LEVEL SECURITY`. Key access posture after `003`, `017`, and `019`:

| Table                                                                                                                                        | `anon`                                            | `authenticated`                                                                                                                                                                                                                                                                                                 | `service_role` | Security Guard Mechanism                                                                                                           |
| :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`                                                                                                                                   | Revoked                                           | `SELECT` own row; `INSERT` free defaults only; `UPDATE` granted ONLY on 10 non-sensitive columns (`full_name`, `avatar_url`, `target_role`, `target_companies`, `experience_level`, `onboarding_complete`, `timezone`, `spaced_repetition_reminders_enabled`, `leaderboard_opt_in`, `leaderboard_display_name`) | Full (`ALL`)   | Column-level `REVOKE`/`GRANT` (`003`, `007`, `008`, `019`) + `BEFORE UPDATE` trigger `guard_profile_sensitive_columns()` (`42501`) |
| `questions`                                                                                                                                  | Revoked                                           | Revoked (`REVOKE ALL` in `003`); reads only via `questions_public` (`is_published=true AND is_premium=false`, `017`)                                                                                                                                                                                            | Full (`ALL`)   | Hides `expected_answer`, `model_answer_summary`, `embedding`, and all `is_premium=true` rows from PostgREST                        |
| `sessions`, `session_questions`, `evaluations`, `user_skills`, `mock_messages`, `usage_counters`, `ai_evaluation_logs`, `leaderboard_weekly` | Revoked                                           | `SELECT` own rows only (`leaderboard_weekly`: any `authenticated`, though table is unused for API reads)                                                                                                                                                                                                        | Full (`ALL`)   | `REVOKE INSERT, UPDATE, DELETE` (`003`, `006`, `009`); prevents score/plan/streak forgery                                          |
| `notifications`                                                                                                                              | Revoked                                           | `SELECT` own + `UPDATE (read_at)` own                                                                                                                                                                                                                                                                           | Full (`ALL`)   | Column-level grant on `read_at` only (`008`)                                                                                       |
| `resumes`                                                                                                                                    | Revoked (by default `auth.uid() = user_id` check) | `ALL` on own rows (`001` policy `"Users can manage own resumes"`) + Storage `insert`/`select` inside `<uid>/`                                                                                                                                                                                                   | Full (`ALL`)   | **Audit note:** `003` did not revoke direct PostgREST `INSERT`/`UPDATE`/`DELETE` on `resumes` unlike `sessions`/`evaluations`      |
| `stripe_events`, `jobs`, `worker_locks`                                                                                                      | Revoked                                           | Revoked (`REVOKE ALL`)                                                                                                                                                                                                                                                                                          | Full (`ALL`)   | Service-only infrastructure tables (`004`, `005`, `008`)                                                                           |

---

## 5. Triggers & Database RPC Functions

### Triggers

1. `trg_profiles_updated_at` (`BEFORE UPDATE ON profiles`) -> `public.update_updated_at()` (`search_path = public, pg_temp` per `003`).
2. `trg_jobs_updated_at` (`BEFORE UPDATE ON jobs`) -> `public.update_updated_at()` (`005`).
3. `trg_update_question_avg` (`AFTER INSERT ON evaluations`) -> `public.refresh_question_avg()` updates `questions.avg_score` and increments `attempt_count = attempt_count + 1` when `status = 'completed' and score is not null`. _(Caveat: fires only `AFTER INSERT`; updating an existing `failed` evaluation row via `upsert` during retry does NOT re-trigger `refresh_question_avg()`.)_
4. `on_auth_user_created` (`AFTER INSERT ON auth.users`) -> `public.handle_new_user()` creates `public.profiles` row (`ON CONFLICT DO NOTHING`, `SECURITY DEFINER`, hardened `search_path` in `003`).
5. `trg_guard_profile_sensitive_columns` (`BEFORE UPDATE ON profiles`) -> `public.guard_profile_sensitive_columns()` (`003` -> updated in `004`, `014`, `016`).

### Verified RPC Functions (All 11 Revoked from `PUBLIC`/`anon`/`authenticated`, Granted ONLY to `service_role`)

1. `create_session_with_questions(...)` (`005`): Atomically inserts session + ordered `session_questions` and returns hydrated JSON.
2. `claim_next_job(p_queue)` (`005` -> updated `015`): `SELECT ... FOR UPDATE SKIP LOCKED` claiming pending `run_after <= now()` OR stale processing jobs locked `< now() - interval '10 minutes'` (`attempts < max_attempts`).
3. `record_user_activity_streak(p_user_id, p_timezone, p_now)` (`007`): Validates timezone against `pg_timezone_names`, calculates local calendar today/yesterday, atomically increments or resets `streak_days`.
4. `upsert_user_skill_atomic(p_user_id, p_topic, p_score, p_now)` (`007`): Atomically updates `mastery_score` (`0.7*old + 0.3*score`), `attempts`, `correct_streak`, `ease_factor`, and `next_review_at` (`72h` >=80, `24h` >=60, `4h` <60).
5. `try_acquire_worker_lease(p_lock_key, p_holder_id, p_ttl_ms)` (`008` -> fixed `012` to `coalesce(..., false)` instead of SQL `NULL`).
6. `release_worker_lease(p_lock_key, p_holder_id)` (`008`): Deletes lease only when owned by `p_holder_id`.
7. `consume_usage_quota(p_user_id, p_metric, p_period_key, p_limit)` (`009`): Upserts counter row and atomically increments `WHERE count < GREATEST(0, p_limit)`.
8. `refund_usage_quota(p_user_id, p_metric, p_period_key)` (`013`): Atomically decrements `GREATEST(0, count - 1)` on AI failure.
9. `record_user_token_usage(p_user_id, p_metric, p_period_key, p_tokens)` (`010`): Accumulates `tokens_used` bigint.
10. `guard_profile_sensitive_columns()` (`003` / `004` / `014` / `016`): Trigger function blocking client mutation of `plan`, `billing_past_due`, `stripe_*`, `last_stripe_event_at`, `deletion_requested_at`, `streak_days`, `last_active_date`, `email`, `id`.
11. `inspect_schema_requirements()` (`018`): `SECURITY DEFINER` metadata snapshot returning `{ tables, views, columns, functions }` from `information_schema`/`pg_proc`.

---

## 6. Chronological Migration History (`001`–`019`)

| #     | File                                  | Primary Effects                                                                                                                                                                                          |
| :---- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `001` | `001_initial_schema.sql`              | Initial 10 tables, indexes, triggers (`update_updated_at`, `refresh_question_avg`, `handle_new_user`), private `resumes` bucket, Realtime on `evaluations`                                               |
| `002` | `002_annual_question_bank.sql`        | `questions.edition_year` + `idx_questions_edition_year`                                                                                                                                                  |
| `003` | `003_security_hardening.sql`          | Column-level `profiles` privileges, sensitive-column trigger, revokes client writes on sessions/evaluations/skills/leaderboard/ai_logs, creates `questions_public` view, sets `search_path` on functions |
| `004` | `004_stripe_idempotency.sql`          | `profiles.billing_past_due`, `stripe_events` table, updates profile guard trigger & insert policy                                                                                                        |
| `005` | `005_session_integrity.sql`           | `jobs` table + `create_session_with_questions` + `claim_next_job`                                                                                                                                        |
| `006` | `006_mock_server_state.sql`           | `questions.owner_user_id`, `questions.session_id`, `mock_messages` table                                                                                                                                 |
| `007` | `007_atomic_streaks_skills.sql`       | `profiles.timezone` + grant, `record_user_activity_streak`, `upsert_user_skill_atomic`                                                                                                                   |
| `008` | `008_spaced_repetition_and_locks.sql` | Spaced-repetition profile columns + grant, `notifications` table, `worker_locks`, lease RPCs                                                                                                             |
| `009` | `009_entitlements_usage_counters.sql` | `usage_counters` table + `consume_usage_quota`                                                                                                                                                           |
| `010` | `010_token_usage_tracking.sql`        | `record_user_token_usage` RPC                                                                                                                                                                            |
| `011` | `011_hot_query_indexes.sql`           | 5 composite/partial query optimization indexes                                                                                                                                                           |
| `012` | `012_worker_lease_boolean_fix.sql`    | Fixes `try_acquire_worker_lease` NULL return on contention                                                                                                                                               |
| `013` | `013_quota_refund.sql`                | Adds `refund_usage_quota` RPC                                                                                                                                                                            |
| `014` | `014_stripe_webhook_safety.sql`       | `stripe_events.status`/`updated_at`, `profiles.last_stripe_event_at`, updates profile guard trigger                                                                                                      |
| `015` | `015_job_reclaim.sql`                 | Updates `claim_next_job` to reclaim `>10m` stale `processing` jobs                                                                                                                                       |
| `016` | `016_account_deletion_cascade.sql`    | `profiles.deletion_requested_at` + guard trigger + `ON DELETE CASCADE` FKs on `evaluations`, `user_skills`, `leaderboard_weekly`, `ai_evaluation_logs`                                                   |
| `017` | `017_questions_public_free_only.sql`  | Restricts `questions_public` view to `is_published=true AND is_premium=false`                                                                                                                            |
| `018` | `018_schema_self_check.sql`           | Adds `inspect_schema_requirements()` introspection RPC                                                                                                                                                   |
| `019` | `019_leaderboard_privacy.sql`         | Adds opt-in leaderboard visibility, display name constraints, column update grant, schema reload                                                                                                         |

---

## 7. Migration `019_leaderboard_privacy.sql` Deep Dive

- **Exact Schema Additions (`supabase/migrations/019_leaderboard_privacy.sql`):**
  1. `profiles.leaderboard_opt_in boolean not null default false` — Default opt-out ensures every existing and new account appears as `"Anonymous candidate"`.
  2. `profiles.leaderboard_display_name text null` — Public leaderboard handle when opted in.
  3. `profiles_leaderboard_display_name_check`: Allows `NULL`, otherwise enforces `char_length(btrim(leaderboard_display_name)) between 2 and 32` AND `not like '%@%'`.
  4. `profiles_leaderboard_opt_in_requires_name_check`: Enforces `leaderboard_opt_in = false` OR non-null trimmed name of length `2..32`.
  5. `grant update (leaderboard_opt_in, leaderboard_display_name) on public.profiles to authenticated` — Preserves owner RLS while allowing Settings self-updates.
  6. `notify pgrst, 'reload schema'`.
- **Confirmation Status on Production (`khxolzqbchsynbnkefde`) & Staging (`ujeqfvuvkaslgymocueo`):**
  - **Staging (`ujeqfvuvkaslgymocueo`):** Confirmed applied `001`–`019` and verified via 18/18 live RLS, grant, constraint, and cache tests per `PRODUCTION_READINESS_REPORT.md`.
  - **Production (`khxolzqbchsynbnkefde`):** Applied manually in Supabase SQL Editor on `2026-12-30`. Read-only `rpc/inspect_schema_requirements` confirmed `HAS_leaderboard_opt_in=True`, `HAS_leaderboard_display_name=True`, and `SCHEMA_CHECK_OK=True` (`MISSING_COUNT=0` across all 14 tables, 1 view, 13 required columns, and 11 RPCs in `schemaCheck.ts`).
  - **Direct SQL Verification Limitation:** Because `psql`, a production DB password, and a Supabase Management API token are unavailable locally and `inspect_schema_requirements()` returns `{columns, functions, tables, views}` only, direct inspection of `pg_constraint` and `information_schema.column_privileges` on `khxolzqbchsynbnkefde` was **not** executed via API (reliance rests on full script execution in SQL Editor without error).

---

## 8. Integrity, Privacy, Deletion & Performance Notes

1. **Deletion & Retention:** `accountDeletion.ts` cancels Stripe billing first, empties Storage `resumes/<userId>/`, deletes all 9 user-owned tables, removes user payloads in `jobs`, deletes `profiles` (cascading any FKs), and deletes `auth.users` last. `aiLogRetention.ts` purges `ai_evaluation_logs` > 30 days.
2. **Privacy Exposure Fixed:** `analyticsController.ts` no longer selects `full_name` or `email` for `/leaderboard`; active session responses and free-tier views run through `sanitizeQuestionRecord()` stripping `expected_answer`, `model_answer_summary`, and `embedding`.
3. **Identified Schema Concerns:**
   - `topicQuestions.ts:292` stores resume-tailored generated questions with `is_published: true` and `owner_user_id = NULL` (unlike `routes/mock.ts` which properly sets `owner_user_id` and `is_published: false`).
   - `resumes` RLS policy (`001`) still permits direct client PostgREST inserts/updates/deletes unlike all other user-owned server-managed tables hardened in `003`.
   - `evaluations` retry upserts (`evaluator.ts:223`) do not re-trigger `trg_update_question_avg` (`AFTER INSERT` only in `001`), so retried failures recovering to `completed` skip updating `questions.avg_score` / `attempt_count`.

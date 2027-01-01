# InterviewGPT — Admin Panel Database Design

> **Status:** Migration `020_admin_security_and_audit.sql` **applied manually to staging (`ujeqfvuvkaslgymocueo`)**; Stage 4 migrations `021_admin_platform_ai_billing.sql`, `022_admin_questions_cms.sql`, and `023_admin_moderation_and_support.sql` **authored locally (NOT applied to any database)**; Stage 5 migration `024` remains planned.
> **Current Schema Baseline:** Migrations `001`–`019` (`supabase/migrations/`).
> **Proposed Migration Range:** `020`–`024` (additive, idempotent, non-destructive).

---

## 1. Existing Tables Reused (Do Not Duplicate)

| Existing Table / View            | Key Columns                                                                                                                                                                                                                                                | How Admin Reuses It                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `public.profiles`                | `id`, `email`, `full_name`, `plan`, `streak_days`, `last_active_date`, `stripe_customer_id`, `stripe_subscription_id`, `billing_past_due`, `last_stripe_event_at`, `deletion_requested_at`, `leaderboard_opt_in`, `leaderboard_display_name`, `created_at` | User directory, profile overview, paid subscription mirror, leaderboard privacy |
| `public.categories`              | `id`, `name`, `slug`, `type`, `display_order`                                                                                                                                                                                                              | Question Bank CMS categorization                                                |
| `public.questions`               | `id`, `category_id`, `title`, `body`, `expected_answer`, `rubric`, `difficulty`, `tags`, `company_tags`, `edition_year`, `is_premium`, `is_published`, `owner_user_id`, `session_id`, `avg_score`, `attempt_count`                                         | Question Bank CMS source of truth                                               |
| `public.questions_public` (view) | Published & non-premium questions                                                                                                                                                                                                                          | Remains unchanged for public/free reads                                         |
| `public.sessions`                | `id`, `user_id`, `mode`, `status`, `overall_score`, `company_filter`, `difficulty_filter`, `started_at`, `completed_at`                                                                                                                                    | Interview operational overview & user session history                           |
| `public.evaluations`             | `id`, `user_id`, `question_id`, `score`, `status`, `model_used`, `processing_ms`, `error_message`, `created_at`                                                                                                                                            | Evaluation failure tracking & quality overview                                  |
| `public.resumes`                 | `id`, `user_id`, `file_name`, `extracted_skills`, `created_at`                                                                                                                                                                                             | Resume counts & metadata only (raw PDF/content NOT exposed by default)          |
| `public.usage_counters`          | `user_id`, `metric`, `period_key`, `count`, `tokens_used`                                                                                                                                                                                                  | Existing atomic quota enforcement (single source of truth)                      |
| `public.stripe_events`           | `id`, `event_type`, `status`, `updated_at`                                                                                                                                                                                                                 | Webhook health & idempotency monitoring                                         |
| `public.jobs`                    | `id`, `queue`, `job_type`, `status`, `attempts`, `max_attempts`, `last_error`, `locked_at`, `run_after`, `completed_at`                                                                                                                                    | Background job monitoring & retry queue                                         |
| `public.leaderboard_weekly`      | `id`, `user_id`, `username`, `total_score`, `sessions_completed`, `week_start`, `rank`                                                                                                                                                                     | Leaderboard moderation view                                                     |
| `public.notifications`           | `id`, `user_id`, `type`, `title`, `body`, `read_at`, `created_at`                                                                                                                                                                                          | Per-user notifications (admin can optionally fan out targeted notices)          |
| `public.ai_evaluation_logs`      | `id`, `user_id`, `phase`, `model_used`, `processing_ms`, `error`, `created_at`                                                                                                                                                                             | Existing eval error trace metadata                                              |

---

## 2. Minimal Additive Changes to Existing Tables

### 2.1 `public.profiles` (Migration `020`)

Why needed: Track account suspension/restriction state and last sign-in activity without mutating `auth.users` or breaking existing queries.

```sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'restricted')),
  ADD COLUMN IF NOT EXISTS account_status_reason text NULL,
  ADD COLUMN IF NOT EXISTS account_status_updated_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_account_status ON public.profiles(account_status);
CREATE INDEX IF NOT EXISTS idx_profiles_created_at_desc ON public.profiles(created_at DESC);
```

- **Security:** Extend `public.guard_profile_sensitive_columns()` trigger so non-`service_role` users can **never** update `account_status`, `account_status_reason`, or `account_status_updated_at`.
- **Rollback:** Drop columns if unused; existing app code ignores unknown nullable/defaulted columns.

### 2.2 `public.questions` (Migration `022`)

Why needed: Support `draft → review → published → archived` publishing workflow without deleting questions referenced by historical `session_questions`.

```sql
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'published'
    CHECK (workflow_status IN ('draft', 'review', 'published', 'archived')),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Backfill unpublished seeded rows to 'draft'
UPDATE public.questions SET workflow_status = 'draft' WHERE is_published = false AND workflow_status = 'published';
CREATE INDEX IF NOT EXISTS idx_questions_workflow_status ON public.questions(workflow_status);
```

- Keep `is_published` synchronized (`workflow_status = 'published'`) so `questions_public` view and all existing queries stay 100% backward compatible.

---

## 3. New Tables Specification

All new admin tables:

- Enable **Row Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`)**.
- Grant **zero direct access** to `anon` and `authenticated` roles by default.
- Are accessed strictly via backend Express routes using the **service role** after `authMiddleware` + `requireAdmin` + `requirePermission` + MFA checks.

### 3.1 Security & RBAC (Migration `020`)

| Table                           | Purpose                      | Key Columns & Constraints                                                                                                                                                                                                         |
| ------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.admin_roles`            | Extensible role definitions  | `id uuid PK`, `name text UNIQUE` (`SUPER_ADMIN`, future `SUPPORT`, `CONTENT_EDITOR`, `FINANCE_READONLY`), `description text`, `created_at timestamptz`                                                                            |
| `public.admin_permissions`      | Fine-grained permission keys | `key text PK` (e.g., `dashboard.read`, `users.read`, `users.suspend`, `users.quota.write`, `promo.write`, `ai.controls.write`, `questions.write`, `audit.read`, `privacy.write`), `description text`                              |
| `public.admin_role_permissions` | Role ↔ Permission mapping    | `role_id uuid FK -> admin_roles`, `permission_key text FK -> admin_permissions`, `PRIMARY KEY (role_id, permission_key)`                                                                                                          |
| `public.admin_users`            | Explicit admin allowlist     | `user_id uuid PK FK -> auth.users(id) ON DELETE CASCADE`, `role_id uuid FK -> admin_roles`, `is_active boolean NOT NULL DEFAULT true`, `require_mfa boolean NOT NULL DEFAULT true`, `notes text`, `created_at`, `created_by uuid` |

### 3.2 Append-Only Audit Logs (Migration `020`)

| Table                     | Purpose                               | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.admin_audit_logs` | Immutable record of all admin actions | `id uuid PK DEFAULT uuid_generate_v4()`, `admin_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL`, `action text NOT NULL`, `target_resource text NOT NULL`, `target_id text NULL`, `reason text NULL`, `previous_values jsonb NULL`, `new_values jsonb NULL`, `request_id text NULL`, `created_at timestamptz NOT NULL DEFAULT now()` |

- **Immutability guard:** Trigger raising exception on `UPDATE` or `DELETE` (even for accidental script mutations), and NO `UPDATE`/`DELETE` policies.
- **Indexes:** `(created_at DESC)`, `(admin_user_id, created_at DESC)`, `(target_resource, target_id)`.

### 3.3 Platform Settings, Feature Flags & Quotas (Migration `021`)

| Table                         | Purpose                                                         | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.platform_settings`    | Single authoritative DB-backed config (non-secret!)             | `key text PK` (`maintenance_mode`, `ai_emergency_stop`, `gemini_enabled`, `openai_fallback_enabled`, `daily_ai_budget_usd`, `monthly_ai_budget_usd`, `plan_limits_free`, `plan_limits_pro`, `feature_flags`, `email_enabled_override`), `value jsonb NOT NULL`, `updated_at timestamptz`, `updated_by uuid`                                                                                                                                                  |
| `public.user_quota_overrides` | Per-user custom/promo quota overrides read by `entitlements.ts` | `id uuid PK`, `user_id uuid FK -> profiles ON DELETE CASCADE`, `metric text CHECK (metric IN ('evaluations_daily', 'mock_sessions_monthly', 'max_resumes'))`, `limit_value integer CHECK (limit_value >= 0)`, `expires_at timestamptz NULL`, `reason text NOT NULL`, `created_by uuid`, `created_at timestamptz`, `UNIQUE (user_id, metric)`                                                                                                                 |
| `public.promotional_access`   | Promo Pro grants completely separate from Stripe billing        | `id uuid PK`, `user_id uuid FK -> profiles ON DELETE CASCADE`, `granted_plan text NOT NULL CHECK (granted_plan IN ('pro', 'enterprise'))`, `starts_at timestamptz NOT NULL DEFAULT now()`, `expires_at timestamptz NOT NULL`, `status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired'))`, `reason text NOT NULL`, `granted_by uuid`, `revoked_by uuid NULL`, `revoked_at timestamptz NULL`, `CHECK (expires_at > starts_at)` |

### 3.4 AI Telemetry & Billing Mirror (Migration `021`)

| Table                               | Purpose                                                                                        | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.ai_usage_events`            | Persistent AI cost/latency/failover telemetry (replaces ephemeral memory-only counters for BI) | `id uuid PK`, `user_id uuid NULL FK -> profiles ON DELETE SET NULL`, `provider text NOT NULL CHECK (provider IN ('gemini', 'openai', 'local-test-stub'))`, `model text NOT NULL`, `feature text NOT NULL` (`evaluate`, `mock_turn`, `mock_scorecard`, `resume_parse`, `embedding`), `status text NOT NULL CHECK (status IN ('ok', 'error', 'rate_limited', 'timeout'))`, `is_fallback boolean NOT NULL DEFAULT false`, `input_tokens integer NOT NULL DEFAULT 0`, `output_tokens integer NOT NULL DEFAULT 0`, `total_tokens integer NOT NULL DEFAULT 0`, `estimated_cost_usd numeric(10,6) NOT NULL DEFAULT 0`, `duration_ms integer NOT NULL DEFAULT 0`, `error_code text NULL`, `created_at timestamptz NOT NULL DEFAULT now()` |
| `public.stripe_transactions_mirror` | Read-only financial ledger populated solely by verified Stripe webhooks                        | `id uuid PK`, `stripe_event_id text UNIQUE NOT NULL`, `stripe_object_id text NOT NULL`, `stripe_customer_id text NULL`, `stripe_subscription_id text NULL`, `user_id uuid NULL FK -> profiles ON DELETE SET NULL`, `event_type text NOT NULL`, `amount_minor integer NOT NULL DEFAULT 0`, `currency text NOT NULL DEFAULT 'inr'`, `status text NOT NULL` (`paid`, `failed`, `refunded`, `partially_refunded`, `disputed`, `pending`), `refunded_minor integer NOT NULL DEFAULT 0`, `dispute_status text NULL`, `occurred_at timestamptz NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`                                                                                                                                |

- **Retention policy:** Prune/aggregate `ai_usage_events` rows older than 90 days into daily rollups via the existing worker scheduler to stay well inside Supabase Free Tier's 500 MB database limit!

### 3.5 CMS, Operations & Privacy (Migrations `022`–`023`)

| Table                        | Purpose                                           | Key Columns & Constraints                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.question_versions`   | Change history for Question Bank CMS              | `id uuid PK`, `question_id uuid FK -> questions ON DELETE CASCADE`, `version_number integer NOT NULL`, `snapshot jsonb NOT NULL`, `change_summary text`, `changed_by uuid`, `created_at timestamptz`, `UNIQUE (question_id, version_number)`                                                                                                                                                                                                           |
| `public.announcements`       | Platform-wide / targeted banners                  | `id uuid PK`, `title text NOT NULL`, `body text NOT NULL`, `type text CHECK (type IN ('info', 'maintenance', 'launch', 'billing'))`, `audience text CHECK (audience IN ('all', 'free', 'pro', 'authenticated'))`, `is_published boolean NOT NULL DEFAULT false`, `starts_at timestamptz NULL`, `ends_at timestamptz NULL`, `created_by uuid`, `created_at timestamptz`, `updated_at timestamptz`                                                       |
| `public.support_tickets`     | Lightweight triage (complements Gmail `/contact`) | `id uuid PK`, `user_id uuid NULL FK -> profiles ON DELETE SET NULL`, `contact_email text NOT NULL`, `category text NOT NULL`, `subject text NOT NULL`, `summary text NOT NULL`, `status text CHECK (status IN ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')) DEFAULT 'open'`, `priority text CHECK (priority IN ('low', 'normal', 'high', 'urgent')) DEFAULT 'normal'`, `internal_notes text NULL`, `created_at`, `updated_at`         |
| `public.leaderboard_reports` | Moderation queue for leaderboard names            | `id uuid PK`, `profile_id uuid FK -> profiles ON DELETE CASCADE`, `reported_name text NOT NULL`, `reason text NOT NULL`, `status text CHECK (status IN ('open', 'resolved', 'dismissed')) DEFAULT 'open'`, `resolved_by uuid NULL`, `created_at`, `resolved_at`                                                                                                                                                                                        |
| `public.privacy_requests`    | Track DPDP data-export & deletion requests        | `id uuid PK`, `user_id uuid NULL FK -> profiles ON DELETE SET NULL`, `request_type text CHECK (request_type IN ('export', 'deletion'))`, `status text CHECK (status IN ('pending', 'in_progress', 'completed', 'failed')) DEFAULT 'pending'`, `job_id uuid NULL FK -> jobs ON DELETE SET NULL`, `reason text NULL`, `last_error text NULL`, `requested_at timestamptz NOT NULL DEFAULT now()`, `completed_at timestamptz NULL`, `handled_by uuid NULL` |

---

## 4. Entity-Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o| ADMIN_USERS : "may be"
    ADMIN_ROLES ||--o{ ADMIN_USERS : "assigned to"
    ADMIN_ROLES ||--o{ ADMIN_ROLE_PERMISSIONS : "grants"
    ADMIN_PERMISSIONS ||--o{ ADMIN_ROLE_PERMISSIONS : "included in"
    ADMIN_USERS ||--o{ ADMIN_AUDIT_LOGS : "records"

    PROFILES ||--o{ USER_QUOTA_OVERRIDES : "has"
    PROFILES ||--o{ PROMOTIONAL_ACCESS : "receives"
    PROFILES ||--o{ AI_USAGE_EVENTS : "generates"
    PROFILES ||--o{ STRIPE_TRANSACTIONS_MIRROR : "billed in"
    PROFILES ||--o{ SUPPORT_TICKETS : "submits"
    PROFILES ||--o{ PRIVACY_REQUESTS : "requests"
    PROFILES ||--o{ LEADERBOARD_REPORTS : "subject of"

    QUESTIONS ||--o{ QUESTION_VERSIONS : "versioned by"
    CATEGORIES ||--o{ QUESTIONS : "classifies"
    JOBS ||--o| PRIVACY_REQUESTS : "executes"
```

---

## 5. Key Indexes (Performance & Free-Tier Safety)

- `ai_usage_events(created_at DESC)`, `ai_usage_events(provider, created_at DESC)`, `ai_usage_events(user_id, created_at DESC)`
- `stripe_transactions_mirror(occurred_at DESC)`, `stripe_transactions_mirror(status, occurred_at DESC)`, `stripe_transactions_mirror(user_id)`
- `admin_audit_logs(created_at DESC)`, `admin_audit_logs(target_resource, target_id)`
- `promotional_access(user_id, status, expires_at)`
- `user_quota_overrides(user_id, metric)` (unique)
- `profiles(account_status)`, `profiles(created_at DESC)`, `profiles(email)` (case-insensitive `lower(email)` index for fast search)
- `questions(workflow_status, difficulty, category_id)`

---

## 6. Schema Check Update & Rollback Strategy

1. Update `server/src/services/supabase/schemaCheck.ts` and `inspect_schema_requirements()` (migration `024`) in lockstep with each migration so `/ready` immediately detects missing admin tables.
2. Every migration is **additive** (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) with zero destructive drops.
3. Rollback order: disable admin routes via config flag / revert commit → revert additive tables only if explicitly approved (keep `admin_audit_logs` archived before any drop).
4. **Never** run migrations against production (`khxolzqbchsynbnkefde`) without staging verification on `ujeqfvuvkaslgymocueo` and explicit user approval.

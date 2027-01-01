# InterviewGPT — Admin Panel API Documentation

> **Status:** Stage 3 routes (`/security/*`, `/audit-logs`) **AND all 10 Stage 4 operational routers** (`/dashboard`, `/users`, `/subscriptions`, `/payments`, `/ai`, `/features`, `/questions`, `/interviews`, `/leaderboard`, `/system`) are **implemented and mounted locally at `/api/v1/admin/*`**. Stage 5 routes (`support`, `notifications`, `analytics`, `privacy`, `settings`) remain planned specifications.
> **Base Path:** `/api/v1/admin/*` (strictly versioned — NOT mounted under unversioned `/api/admin`).
> **Default Middleware on ALL routes:** `adminLimiter` → `authMiddleware` → `requireAdmin` → `requireMfaAal2` → `requirePermission(...)`.
> **Error Format:** Existing `{ error: string, code?: string }` via `ApiError` + `errorHandler`.
> **Pagination Convention:** `?limit=25&offset=0` (max `limit = 100`) returning `{ items, total, limit, offset }`.

---

## 1. Security & Session (`/api/v1/admin/security`)

| Method  | Path                       | Permission       | Audit? | Description                                                                                                                                        |
| ------- | -------------------------- | ---------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/security/me`             | _(active admin)_ | No     | Returns `{ admin: { userId, role, permissions, requireMfa, mfaVerified } }` (does not fail on `aal1` so UI can prompt MFA enrollment/verification) |
| `GET`   | `/security/admins`         | `security.read`  | No     | List admin accounts & active roles                                                                                                                 |
| `POST`  | `/security/admins`         | `security.write` | Yes    | Grant admin role to an existing user (`{ userId, roleName, reason }`)                                                                              |
| `PATCH` | `/security/admins/:userId` | `security.write` | Yes    | Activate/deactivate or change role (prevents self-lockout / removing last `SUPER_ADMIN`)                                                           |

## 2. Dashboard (`/api/v1/admin/dashboard`)

| Method | Path                                     | Permission       | Notes                                                                                                                                                                                                                                                     |
| ------ | ---------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/dashboard/overview?range=7d\|30d\|90d` | `dashboard.read` | Cached 60s in Redis (or memory fallback). Returns KPI totals for users (total, DAU/WAU/MAU, suspended, Free/Pro), subscriptions, revenue mirror (marked `source: "stripe_mirror"` / `null` if unavailable), AI usage/cost, interviews, and health summary |
| `GET`  | `/dashboard/charts?range=30d`            | `dashboard.read` | Daily buckets for user growth, AI requests/tokens, revenue mirror, interview completions                                                                                                                                                                  |

## 3. Users (`/api/v1/admin/users`)

| Method   | Path                                | Permission          | Audit? | Notes                                                                                                                                              |
| -------- | ----------------------------------- | ------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/users`                            | `users.read`        | No     | Paginated search (`q`, `plan`, `status`, `sort`, `from`, `to`). Excludes secrets & raw resumes                                                     |
| `GET`    | `/users/:id`                        | `users.read`        | No     | Profile overview + plan + promo status + usage summary + counts                                                                                    |
| `GET`    | `/users/:id/history`                | `users.read`        | No     | Tabbed metadata: sessions, evaluations (no raw answer text), resume metadata (`file_name`, `created_at` only), payment mirror, recent audit events |
| `POST`   | `/users/:id/suspend`                | `users.suspend`     | Yes    | `{ reason }` → sets `account_status='suspended'`, invalidates auth cache                                                                           |
| `POST`   | `/users/:id/restrict`               | `users.suspend`     | Yes    | `{ reason }` → sets `account_status='restricted'`, invalidates auth cache                                                                          |
| `POST`   | `/users/:id/reactivate`             | `users.suspend`     | Yes    | `{ reason }` → sets `account_status='active'`, invalidates auth cache                                                                              |
| `POST`   | `/users/:id/quota-reset`            | `users.quota.write` | Yes    | `{ metric, reason }` → resets current UTC period counter in `usage_counters`                                                                       |
| `POST`   | `/users/:id/quota-override`         | `users.quota.write` | Yes    | `{ metric, limitValue, expiresAt, reason }` → upserts `user_quota_overrides`                                                                       |
| `DELETE` | `/users/:id/quota-override/:metric` | `users.quota.write` | Yes    | `{ reason }` → removes override                                                                                                                    |
| `POST`   | `/users/:id/delete-request`         | `privacy.write`     | Yes    | `{ reason }` → creates `privacy_requests` row + enqueues existing `account_deletion` job                                                           |

## 4. Subscriptions (`/api/v1/admin/subscriptions`)

| Method  | Path                               | Permission           | Audit? | Notes                                                                                                   |
| ------- | ---------------------------------- | -------------------- | ------ | ------------------------------------------------------------------------------------------------------- |
| `GET`   | `/subscriptions`                   | `subscriptions.read` | No     | Filter by `plan`, `billing_past_due`, `has_promo`. Includes safe Stripe customer dashboard URL template |
| `GET`   | `/subscriptions/promos`            | `subscriptions.read` | No     | Active/revoked/expired `promotional_access` records                                                     |
| `POST`  | `/subscriptions/promos`            | `promo.write`        | Yes    | `{ userId, grantedPlan, expiresAt, reason }` — **never mutates Stripe columns**                         |
| `PATCH` | `/subscriptions/promos/:id/extend` | `promo.write`        | Yes    | `{ expiresAt, reason }`                                                                                 |
| `POST`  | `/subscriptions/promos/:id/revoke` | `promo.write`        | Yes    | `{ reason }` → sets `status='revoked'`, invalidates auth cache                                          |

## 5. Payments (`/api/v1/admin/payments`) — Read-Only

| Method | Path                          | Permission      | Notes                                                                                         |
| ------ | ----------------------------- | --------------- | --------------------------------------------------------------------------------------------- |
| `GET`  | `/payments`                   | `payments.read` | Paginated `stripe_transactions_mirror` (`status`, `from`, `to`, `q`) + Stripe link references |
| `GET`  | `/payments/summary?range=30d` | `payments.read` | Revenue, failed amount, refund/dispute counts, and `lastWebhookAt` staleness indicator        |

## 6. AI Management (`/api/v1/admin/ai`)

| Method  | Path                      | Permission          | Audit? | Notes                                                                                                                                                          |
| ------- | ------------------------- | ------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/ai/usage?range=7d\|30d` | `ai.read`           | No     | Totals by provider (`gemini`/`openai`), feature, status, fallback count, input/output tokens, estimated USD cost, latency                                      |
| `GET`   | `/ai/settings`            | `ai.read`           | No     | Returns non-secret runtime toggles (`ai_emergency_stop`, `gemini_enabled`, `openai_fallback_enabled`, budgets, model names, circuit state)                     |
| `PATCH` | `/ai/settings`            | `ai.controls.write` | Yes    | Zod-validated toggle/budget update → writes `platform_settings` + invalidates config cache immediately                                                         |
| `GET`   | `/ai/quality`             | `ai.read`           | No     | Latest evaluation failure counts, model score distribution aggregates, and static golden eval report metadata (`server/evals/results/golden-eval-report.json`) |

## 7. Features & Quotas (`/api/v1/admin/features`)

| Method  | Path        | Permission       | Audit? | Notes                                                                                                                         |
| ------- | ----------- | ---------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/features` | `features.read`  | No     | Returns `platform_settings` plan limits, feature flags, `maintenance_mode`                                                    |
| `PATCH` | `/features` | `features.write` | Yes    | Updates plan limits/flags/maintenance mode in `platform_settings` (single authoritative source consumed by `entitlements.ts`) |

## 8. Question Bank CMS (`/api/v1/admin/questions`)

| Method  | Path                        | Permission        | Audit? | Notes                                                                                                    |
| ------- | --------------------------- | ----------------- | ------ | -------------------------------------------------------------------------------------------------------- |
| `GET`   | `/questions`                | `questions.read`  | No     | Search/filter by `workflow_status`, `category_id`, `difficulty`, `company`, `edition_year`, `is_premium` |
| `GET`   | `/questions/:id`            | `questions.read`  | No     | Full question + version list                                                                             |
| `POST`  | `/questions`                | `questions.write` | Yes    | Creates question in `draft` status + version `1` snapshot; validates rubric sums to 100                  |
| `PATCH` | `/questions/:id`            | `questions.write` | Yes    | Edits question + appends `question_versions` snapshot                                                    |
| `POST`  | `/questions/:id/transition` | `questions.write` | Yes    | Enforces `draft → review → published → archived` transitions; syncs `is_published`                       |
| `GET`   | `/questions/categories`     | `questions.read`  | No     | Reuses `public.categories`                                                                               |

## 9. Interviews (`/api/v1/admin/interviews`)

| Method | Path                             | Permission        | Notes                                                                                                    |
| ------ | -------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| `GET`  | `/interviews/overview?range=30d` | `interviews.read` | Aggregate counts, completion/failure rates, eval errors, popular roles & categories, avg `processing_ms` |
| `GET`  | `/interviews`                    | `interviews.read` | Paginated operational list (mode, role, status, score, timestamps — **no raw transcripts**)              |

## 10. Leaderboard Moderation (`/api/v1/admin/leaderboard`)

| Method  | Path                                 | Permission             | Audit? | Notes                                                                                                            |
| ------- | ------------------------------------ | ---------------------- | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/leaderboard`                       | `leaderboard.read`     | No     | Lists opted-in names + anonymous indicator + open `leaderboard_reports`                                          |
| `POST`  | `/leaderboard/:profileId/reset-name` | `leaderboard.moderate` | Yes    | `{ reason }` → clears `leaderboard_display_name`, sets `leaderboard_opt_in=false` (never opts a private user IN) |
| `PATCH` | `/leaderboard/reports/:id`           | `leaderboard.moderate` | Yes    | `{ status: "resolved" \| "dismissed", reason }`                                                                  |

## 11. Support (`/api/v1/admin/support`)

| Method  | Path           | Permission      | Audit? | Notes                                                                      |
| ------- | -------------- | --------------- | ------ | -------------------------------------------------------------------------- |
| `GET`   | `/support`     | `support.read`  | No     | Paginated `support_tickets` filterable by `status`, `priority`, `category` |
| `POST`  | `/support`     | `support.write` | Yes    | Log ticket manually from Gmail support inbox                               |
| `PATCH` | `/support/:id` | `support.write` | Yes    | Update status, priority, `internal_notes`                                  |

## 12. System Health (`/api/v1/admin/system`)

| Method | Path                         | Permission          | Audit? | Notes                                                                                                                                                                           |
| ------ | ---------------------------- | ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/system/health`             | `system.read`       | No     | Real checks for DB, schema, Redis, Gemini circuit state, OpenAI config, Resend (`EMAIL_ENABLED`), last Stripe webhook event, `jobs` counts by status + external dashboard links |
| `GET`  | `/system/jobs?status=failed` | `system.read`       | No     | Paginated `jobs` table rows (sanitized `last_error`, no raw payload secrets)                                                                                                    |
| `POST` | `/system/jobs/:id/retry`     | `system.jobs.retry` | Yes    | Resets failed job back to `pending` (`attempts=0`)                                                                                                                              |

## 13. Notifications & Announcements (`/api/v1/admin/notifications`)

| Method   | Path                               | Permission            | Audit? | Notes                                   |
| -------- | ---------------------------------- | --------------------- | ------ | --------------------------------------- |
| `GET`    | `/notifications/announcements`     | `announcements.read`  | No     | Lists all `announcements`               |
| `POST`   | `/notifications/announcements`     | `announcements.write` | Yes    | Creates announcement (draft by default) |
| `PATCH`  | `/notifications/announcements/:id` | `announcements.write` | Yes    | Edit / publish / unpublish              |
| `DELETE` | `/notifications/announcements/:id` | `announcements.write` | Yes    | Archive/remove announcement             |

_(Plus read-only public/user endpoint `GET /api/v1/announcements/active` for rendering active banners inside the app!)_

## 14. Analytics & CSV Exports (`/api/v1/admin/analytics`)

| Method | Path                                                            | Permission         | Audit? | Notes                                                                            |
| ------ | --------------------------------------------------------------- | ------------------ | ------ | -------------------------------------------------------------------------------- |
| `GET`  | `/analytics/summary?range=30d\|90d`                             | `analytics.read`   | No     | Growth, conversion, retention, cancellation rate, feature usage                  |
| `GET`  | `/analytics/export?dataset=users\|payments\|ai_usage&range=30d` | `analytics.export` | Yes    | Streaming/bounded CSV (max 10,000 rows, PII-minimized, strict rate limit `5/hr`) |

## 15. Audit Logs (`/api/v1/admin/audit-logs`) — Read-Only

| Method | Path          | Permission   | Notes                                                                                                                       |
| ------ | ------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/audit-logs` | `audit.read` | Filterable by `admin_user_id`, `action`, `target_resource`, `target_id`, `from`, `to`. No POST/PATCH/DELETE endpoints exist |

## 16. Privacy Requests (`/api/v1/admin/privacy`)

| Method  | Path                          | Permission      | Audit? | Notes                                                                              |
| ------- | ----------------------------- | --------------- | ------ | ---------------------------------------------------------------------------------- |
| `GET`   | `/privacy/requests`           | `privacy.read`  | No     | Paginated `privacy_requests` (`type`, `status`) + linked job status                |
| `POST`  | `/privacy/requests/:id/retry` | `privacy.write` | Yes    | Re-enqueues failed `account_deletion` job via existing `enqueueAccountDeletionJob` |
| `PATCH` | `/privacy/requests/:id`       | `privacy.write` | Yes    | Updates request status/notes for manual export fulfillment                         |

## 17. Platform Settings (`/api/v1/admin/settings`) — Read-Only

| Method | Path        | Permission      | Notes                                                                                                                                                                                                             |
| ------ | ----------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/settings` | `settings.read` | Environment label, configured booleans (Stripe, Gemini, OpenAI, Resend, Redis, Sentry, Turnstile), `EMAIL_ENABLED`, `CODE_EXEC_PROVIDER`, active model names, maintenance status. **Never returns secret values** |

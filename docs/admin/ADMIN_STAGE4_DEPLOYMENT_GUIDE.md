# InterviewGPT — Stage 4 Admin Panel Deployment Guide

> **Scope:** **Staging / Development ONLY** (`ujeqfvuvkaslgymocueo` + `interviewgtp-development-*`).
> **Do NOT execute against production (`khxolzqbchsynbnkefde`) without separate explicit review and approval.**

---

## Pre-Deployment Checklist

1. Confirm Stage 3 (`020_admin_security_and_audit.sql`) is already applied and `SUPER_ADMIN` TOTP MFA (`aal2`) works.
2. Confirm automated verification passed:
   - Server: `lint=0`, `typecheck=0`, `test=0` (`47/47` files, `156/156` tests), `build=0`
   - Client: `lint=0`, `typecheck=0`, `test=0` (`27/27` files, `118/118` tests), `vite build --mode staging=0`
3. Verify `EMAIL_ENABLED=false` remains preserved on API and worker services.

---

## Step 1 — Review & Apply Sequential Migrations (Staging Only)

Apply manually in **Supabase SQL Editor** for staging project **`ujeqfvuvkaslgymocueo`** in exact order:

1. `supabase/migrations/021_admin_platform_ai_billing.sql`
   - Creates `platform_settings`, `user_quota_overrides`, `promotional_access`, `ai_usage_events`, `stripe_transactions_mirror`.
   - Enables RLS & revokes `anon`/`authenticated` grants.
   - Seeds 9 default `platform_settings` rows and attaches all 17 Stage 4 permission keys to `SUPER_ADMIN`.
2. `supabase/migrations/022_admin_questions_cms.sql`
   - Adds `questions.workflow_status`, `updated_at`, `updated_by`, and `question_versions` (with RLS).
3. `supabase/migrations/023_admin_moderation_and_support.sql`
   - Creates `leaderboard_reports` (with RLS).

### Post-Migration SQL Sanity Check

```sql
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'platform_settings',
    'user_quota_overrides',
    'promotional_access',
    'ai_usage_events',
    'stripe_transactions_mirror',
    'question_versions',
    'leaderboard_reports'
  );
```

Confirm all 7 tables return `42501` permission denied when queried as `anon`.

---

## Step 2 — Deploy Development Services (After Explicit Git Push Approval)

1. Push approved branch/commit strictly to `origin` (`2k22csai2213277/Interviewgtp-development`). Never touch `old-origin` (`Vaibhav1930/Interview-GPT`).
2. Render auto-deploys staging API (`interviewgtp-development-2`) and frontend (`interviewgtp-development-1`).
3. Verify `/health` (`200`), `/ready` (`200`, `database: ok`, `schema: ok`), and unauthenticated `/api/v1/admin/dashboard/overview` (`401`).

---

## Step 3 — Live Smoke Verification

1. Sign in as `SUPER_ADMIN` with Google OAuth + TOTP MFA (`aal2`).
2. Confirm `/admin/dashboard` switches from **Pending 021** to live database-backed metrics.
3. Verify `/admin/ai` shows `DB backed` badge and test toggling **Daily budget warning** with an audit reason.
4. Confirm the mutation appears immediately in `/admin/audit-logs`.
5. Replay a Stripe sandbox webhook test event and confirm `/admin/payments` records a row.

---

## Rollback Plan

- **Application rollback:** Revert the Stage 4 commit on `origin/main` (Render redeploys Stage 3 cleanly).
- **Schema safety:** All migrations `021`–`023` are purely additive and backward-compatible with Stage 3 and user-facing routes; no destructive drops are required to roll back application code.

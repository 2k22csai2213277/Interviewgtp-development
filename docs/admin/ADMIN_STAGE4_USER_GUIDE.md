# InterviewGPT — Stage 4 Admin Panel User Guide

> **Audience:** Authorized `SUPER_ADMIN` and future least-privilege operators.
> **Access:** Navigate to `/admin/dashboard` (or `/admin`) after signing in with your allowlisted account and verifying **TOTP MFA (`aal2`)**.

---

## Navigation Overview

The left sidebar groups all 12 admin routes into four sections:

1. **Overview:** `Dashboard` (`/admin/dashboard`), `Security Status` (`/admin`)
2. **Operations:** `Users`, `Subscriptions`, `Payments`, `Interviews`, `Question Bank`, `Leaderboard`
3. **Platform:** `AI Management`, `Features & Quotas`, `System Health`
4. **Security:** `Admin Accounts`, `Audit Logs`

Every privileged mutation opens a confirmation dialog requiring an **audit reason (minimum 5 characters)**. All changes are appended immutably to `admin_audit_logs`.

---

## Module Quick Reference

| Module                | What You Can Do                                                                                                                                                                | Important Guardrail                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| **Dashboard**         | View user growth, DAU/WAU/MAU, subscriptions, mock/eval counts, revenue mirror, AI usage, and live health indicators across `7d` / `30d` / `90d`.                              | Displays **Pending 021** honestly until migration `021` is applied — never shows placeholder numbers.     |
| **Users**             | Search/filter by plan or status, inspect safe profile metadata, suspend/restrict/reactivate accounts, and reset today's UTC `evaluations_daily` quota.                         | Raw resumes, transcripts, and secrets are redacted. Suspension invalidates active JWT caches immediately. |
| **Subscriptions**     | Inspect Stripe paid subscriptions (`plan`, `billing_past_due`) and grant/extend/revoke **promotional Pro access**.                                                             | Promo grants live in `promotional_access` and **never** overwrite Stripe billing fields.                  |
| **Payments**          | Review mirrored Stripe transactions, collected/failed/refunded totals, and disputes.                                                                                           | **Strictly read-only.** Use the **Open Stripe Dashboard** link to issue refunds or resolve disputes.      |
| **AI Management**     | Monitor Gemini/OpenAI requests, tokens, estimated USD cost, latency, fallbacks, and circuit state. Toggle providers, adjust budget warnings, or trigger **Emergency AI Stop**. | Changes propagate within 30s across API instances. API keys are never displayed.                          |
| **Features & Quotas** | Edit Free/Pro limits (`evaluationsPerDay`, `mocksPerMonth`, `maxResumes`, premium question access), toggle feature flags, and switch **Maintenance Mode**.                     | Reused directly by `entitlements.ts` — single authoritative source of truth.                              |
| **Question Bank CMS** | Search/filter questions, create draft questions, publish/unpublish, and archive outdated items.                                                                                | Invalid state transitions (e.g., `published → review`) are blocked server-side.                           |
| **Interviews**        | Inspect completion rates, failed evaluations, avg processing latency, popular modes/companies, and session metadata.                                                           | Candidate transcripts and uploaded resumes are redacted by design.                                        |
| **Leaderboard**       | Review opted-in public display names, reset inappropriate names, and view moderation reports.                                                                                  | Admins can **only** clear a name & opt a user out — never force opt-in.                                   |
| **System Health**     | Check DB, schema, Redis, Gemini circuit, OpenAI, Stripe, Email kill switch, Sentry status, external console links, and retry failed background jobs.                           | Job retry resets a failed job back to `pending` with a required audit reason.                             |

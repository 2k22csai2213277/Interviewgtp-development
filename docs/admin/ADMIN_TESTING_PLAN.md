# InterviewGPT — Admin Panel Testing Plan

> **Stage 4 Status (2027-01-01 — LOCAL VERIFIED):** All automated suites are **100% green**: Server `47/47` files / `156/156` tests (`lint=0`, `typecheck=0`, `build=0`, including `adminStage4.test.ts` 5/5); Client `27/27` files / `118/118` tests (`lint=0`, `typecheck=0`, `vite build --mode staging=0`, including `adminStage4.test.tsx` 5/5). Visual UI previews captured and inspected for light/dark Dashboard, Users, AI Management, Question Bank CMS, and System Health.
> **Stage 3 Status (2027-01-01 — LIVE VERIFIED):** Staging Supabase `020` verified live (`ujeqfvuvkaslgymocueo`, `SUPER_ADMIN` active, all 5 admin tables blocked `42501` for `anon`). **Owner live browser verification confirmed:** Google OAuth returns cleanly to `/admin`, Super Admin login works, TOTP MFA **`aal2`** verified, `/admin/security` loads and displays the admin account, and `/admin/audit-logs` loads correctly. See `ADMIN_CHANGELOG.md` for full evidence.
> Uses existing repository tooling: **Vitest** (`server/tests/`, `client/src/tests/`), **MSW** (`client`), **Playwright + axe-core** (`client`).
> No test may be marked passed until executed with exit code `0`.

---

## 1. Unit Tests

### Backend (`server/tests/admin*.test.ts`)

- **RBAC & permissions:** `requireAdmin`, `requireMfaAal2`, `requirePermission` allow/deny matrices; inactive admin rejected; last `SUPER_ADMIN` self-demotion prevented.
- **Audit logger:** recursive redaction strips `password`, `token`, `apiKey`, `secret`, `user_answer`, `voice_transcript`, `code_answer`, `file_url`; records `previous_values`, `new_values`, `request_id`.
- **Entitlements integration:** `resolveEffectivePlan()` combines paid `profiles.plan` + active `promotional_access` (ignoring revoked/expired promos); `user_quota_overrides` overrides `platform_settings` defaults without duplicating quota logic.
- **AI kill switch & cost calc:** `ai_emergency_stop=true` blocks Gemini & OpenAI calls and returns `503`; daily/monthly budget thresholds trigger block; cost estimation math verified for Gemini/OpenAI token rates.
- **Question workflow:** validates `draft → review → published → archived` transitions, rejects invalid transitions, enforces rubric sum = 100, syncs `is_published`.
- **Leaderboard moderation:** reset action clears name & sets `leaderboard_opt_in=false`; verifies no admin endpoint can force `leaderboard_opt_in=true`.
- **Privacy & CSV export:** CSV escaping (formula injection prevention `=`, `+`, `-`, `@`), bounded 10,000-row cap, email/PII minimization.

### Frontend (`client/src/tests/admin*.test.tsx`)

- `AdminGuard` redirects unauthenticated users to `/login`, shows Access Denied for normal users, prompts TOTP MFA for `aal1` admins.
- `AdminShellLayout` renders collapsible sidebar, breadcrumbs, theme toggle, responsive mobile drawer, and filters nav items by permission.
- Reusable `DataTable` handles loading skeletons, empty states, error/retry states, search debounce, sorting, and pagination.
- Confirmation `Modal` blocks submit until required reason (and typed confirm text for critical actions) is provided.
- `Contact` / `Support`, `QuestionBank` editor preview, `AI Controls` emergency stop toggle, and `AuditLogs` diff viewer render cleanly without fabricated data.

---

## 2. Integration Tests (Backend + Staging DB)

- **Admin auth & RLS:** verify `anon` and `authenticated` roles receive permission errors on every `admin_*` table (`admin_users`, `admin_audit_logs`, `platform_settings`, `promotional_access`, `ai_usage_events`, `stripe_transactions_mirror`, `privacy_requests`).
- **Immutability trigger:** confirm `UPDATE` and `DELETE` on `admin_audit_logs` fail with DB exception.
- **Profile trigger:** confirm non-`service_role` user cannot alter `account_status`, `account_status_reason`, or `account_status_updated_at`.
- **Stripe webhook mirror:** replay test `checkout.session.completed`, `invoice.payment_failed`, `charge.refunded`, and `charge.dispute.created` events → verify `stripe_transactions_mirror` records accurate amounts, currency, and idempotency.
- **Quota reset & override:** reset today's UTC `evaluations_daily` counter and confirm next evaluation succeeds; verify override expiry reverts to plan limit.
- **Account suspension:** suspend user → verify cached JWT is invalidated immediately → subsequent user API call returns `403 ACCOUNT_SUSPENDED`.
- **Question publish sync:** transition `draft → review → published` → verify question appears in `questions_public` view only when non-premium; archive → disappears from `questions_public` while existing `session_questions` remain intact.
- **Job retry:** force a failed `account_deletion` / `mock_completion` job → retry via `/api/v1/admin/system/jobs/:id/retry` → verify status returns to `pending` with `attempts=0` and audit log written.

---

## 3. Security & Abuse Tests

| Test Case                                                                               | Expected Result                                |
| --------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Unauthenticated call to every `/api/v1/admin/*` route                                   | `401 Unauthorized`                             |
| Standard authenticated user to every `/api/v1/admin/*` route                            | `403 Forbidden`                                |
| Active admin without MFA (`aal1`) to any mutation or read route (except `/security/me`) | `403 ADMIN_MFA_REQUIRED`                       |
| Parameter tampering / invalid UUID (IDOR probe)                                         | `400` or `404`, zero cross-record leak         |
| Admin settings response inspection                                                      | Zero API keys, tokens, DSNs, or Stripe secrets |
| Burst requests against admin read/mutation/export routes                                | `429 Too Many Requests` + `Retry-After` header |
| Formula injection string in CSV export (`=cmd\|' /C calc'!A0`)                          | Safely neutralized with leading quote          |
| Normal user calling `PATCH /api/v1/auth/me` with `account_status` / `plan` / `role`     | Ignored/rejected by Zod & DB trigger           |

---

## 4. UI & Accessibility Tests (Playwright + axe-core)

- Admin login + MFA gate flow (desktop `1440×900` and mobile `390×844`)
- Sidebar navigation across all admin routes with zero console errors or horizontal overflow (`1440px` → `360px`)
- User search → detail tabs → suspend with reason → audit log shows entry
- Question Bank create draft → preview → publish → archive
- AI emergency stop toggle confirmation + visible banner state
- Keyboard navigation + focus restoration on modals/drawers + `axe-core` critical/serious violation count = `0`
- Light & Dark Summit theme contrast checks

---

## 5. Performance Checks

- Verify `GET /api/v1/admin/dashboard/overview` hits Redis/memory cache on repeat calls (< 50ms cache hit vs DB query).
- Verify list endpoints cap `limit <= 100` and use indexed sort columns (`created_at DESC`, `occurred_at DESC`).
- Verify `/admin/*` bundle is lazy-loaded (does not inflate initial user landing bundle).
- Confirm zero N+1 query loops in user/question/payment list handlers.

---

## 6. Regression Suite (Existing InterviewGPT Flows)

Run the full existing **client** (`24` Vitest files / `107+` tests) and **server** Vitest suites to guarantee zero regressions across:

- Registration (with 12-char password policy), login, Google OAuth callback, idle session timeout
- Resume upload, extraction, and evaluation
- Mock interview loop, fullscreen/overlay fix, scorecard generation
- Quota consumption & refund on AI error
- Stripe checkout, portal, and webhook idempotency/refunds/disputes
- Account deletion cascade (`016`)
- Leaderboard opt-in privacy (`019`)
- Email kill switch (`EMAIL_ENABLED=false`)

# InterviewGPT — Admin Panel Security Plan

> **Status:** Stage 3 Security Foundation **live verified on staging (`ujeqfvuvkaslgymocueo`)**; Stage 4 operational modules enforce `authMiddleware` → `requireAdmin` → `requireMfaAal2` → `requirePermission(...)` on every endpoint, with read-only billing (`stripe_transactions_mirror`), redacted interview/user APIs, opt-out-only leaderboard moderation, and RLS + `REVOKE ALL` from `anon`/`authenticated` across migrations `021`–`023` (local drafts, not yet applied).

---

## 1. Threat Model & Mitigations

| Threat                                             | Risk     | Mitigation                                                                                                                                                                                                              |
| -------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Privilege escalation (user promotes self to admin) | Critical | Explicit `admin_users` allowlist table with **no** `anon`/`authenticated` insert/update/delete grants; RLS locked to `service_role` only; `guard_profile_sensitive_columns()` extended to block `account_status*` edits |
| Frontend-only route hiding                         | Critical | Every `/api/v1/admin/*` route runs `authMiddleware` + `requireAdmin` + `requirePermission(key)` + MFA check on the backend                                                                                              |
| Compromised admin password                         | Critical | Require **Supabase Auth MFA (TOTP, `aal2`)** for all admin accounts on every `/api/v1/admin/*` request (`requireAal2`)                                                                                                  |
| Stolen/expired session                             | High     | Re-use Redis-backed `authMiddleware` token revocation (`revokeAuthToken`) + shorter **30-minute admin idle timeout** (separate from standard 1-hour user timeout)                                                       |
| Audit log tampering / cover-up                     | High     | PostgreSQL trigger blocking `UPDATE` and `DELETE` on `admin_audit_logs`; sanitized before/after JSON snapshots; no delete endpoints                                                                                     |
| Sensitive PII / secret leakage                     | High     | Mask emails where appropriate in list views; **never** return API keys, JWTs, passwords, raw PDFs, resume text, or full interview transcripts in admin APIs by default                                                  |
| Forged Stripe payments via admin                   | High     | Separate `promotional_access` table; admin UI has **no** endpoint to write `stripe_customer_id`, `stripe_subscription_id`, or simulate paid Stripe events                                                               |
| CSRF & Cross-Origin abuse                          | Medium   | Bearer-token auth (`Authorization: Bearer <jwt>`, no cookie-based session auth) + strict CORS allowlist + JSON-only bodies + `helmet` CSP/HSTS/X-Frame-Options                                                          |
| Brute-force / scraping admin APIs                  | Medium   | Dedicated strict rate limiters (`adminReadLimiter`: 60/min, `adminMutationLimiter`: 20/min, `adminExportLimiter`: 5/hr) backed by `HybridWindowStore`                                                                   |
| IDOR across user/ticket/question IDs               | Medium   | Strict Zod UUID validation on every `:id` parameter + explicit DB lookup + audit logging of `target_id`                                                                                                                 |
| Weak password policy in dev repo                   | Medium   | **Phase 0:** Sync production's 12-char + complexity password policy into `client/src/pages/Signup.tsx` and `server/src/routes/auth.ts` before starting Stage 3                                                          |

---

## 2. Authentication & Session Design

1. **Identity provider:** Reuse **Supabase Auth** (NOT Clerk). Administrators sign in through the normal Supabase Auth login flow; **there is no separate hardcoded admin password or static API key**.
2. **Backend verification chain (`server/src/middleware/adminAuthMiddleware.ts`):**
   - `authMiddleware`: validates JWT signature (JWKS / `SUPABASE_JWT_SECRET`) and checks Redis revocation list.
   - `requireAdmin`: queries `public.admin_users` joined with `admin_roles` and `admin_role_permissions` (cached in memory for ≤ 30s, invalidated on any role/status mutation or `revokeAuthToken`). Rejects missing/inactive rows with generic `403 Forbidden`.
   - `requireMfaAal2`: decodes verified JWT `aal` claim; when `admin.require_mfa === true` and `aal !== "aal2"`, rejects with `403 { error: "MFA verification required", code: "ADMIN_MFA_REQUIRED" }`.
   - `requirePermission(permissionKey)`: verifies `permissionKey` is in the admin's active permission set.
3. **Bootstrap of the very first `SUPER_ADMIN`:**
   - Never expose a public "become admin" endpoint.
   - First `SUPER_ADMIN` is inserted manually via a reviewed, one-time SQL statement in Supabase SQL Editor for the owner's verified `auth.users.id`.

---

## 3. Role-Based Access Control (RBAC)

Initial active role: **`SUPER_ADMIN`** (all permissions).
Schema supports future least-privilege roles without migration changes:

- `SUPPORT` — `dashboard.read`, `users.read`, `users.quota.write`, `support.*`, `leaderboard.moderate`
- `CONTENT_EDITOR` — `questions.*`, `announcements.*`
- `FINANCE_READONLY` — `dashboard.read`, `subscriptions.read`, `payments.read`, `analytics.read`

---

## 4. Audit Logging Sanitization Rules

Every sensitive mutation writes to `public.admin_audit_logs`:

- **Required fields:** `admin_user_id`, `action`, `target_resource`, `target_id`, `reason` (mandatory non-empty string ≥ 5 chars for destructive/privileged actions), `previous_values`, `new_values`, `request_id` (from `requestIdMiddleware`).
- **Redaction deny-list (recursive sanitizer before INSERT):**
  - `password`, `token`, `access_token`, `refresh_token`, `secret`, `apiKey`, `api_key`, `authorization`, `cookie`, `stripe_signature`, `file_url`, `extracted_experience`, `user_answer`, `voice_transcript`, `code_answer`.
- **Confirmation UX:** Destructive/global actions (`users.delete`, `users.suspend`, `promo.revoke`, `ai.emergency_stop`, `maintenance_mode`) require typing the target identifier or action keyword in a confirmation `Modal`.

---

## 5. Suspension Enforcement for Existing Users

When an admin suspends or restricts a user (`profiles.account_status`):

- Immediately call `invalidateAuthCache(undefined, userId)` (existing helper in `authMiddleware.ts`) so the cached JWT profile drops across all API instances.
- In `authMiddleware.ts`, if `profile.account_status === "suspended"`, reject protected user API calls with `403 { error: "Account suspended", code: "ACCOUNT_SUSPENDED" }` (still allowing `/api/auth/logout`).
- If `profile.account_status === "restricted"`, block AI/upload/mutation routes while letting the user view history/settings/contact support.

---

## 6. Secret & Environment Safety

- Admin `/api/v1/admin/settings` returns **only booleans & non-secret labels** (e.g., `geminiConfigured: true`, `emailEnabled: false`, `nodeEnv: "production"`, `geminiModel: "gemini-2.5-flash"`).
- **Zero** editable environment variables via the web UI.
- **Zero** external Render/Supabase/Stripe secret keys exposed to client bundles.

---

## 7. Security Test Checklist (Gate Before Stage 4)

- [ ] Unauthenticated request to every `/api/v1/admin/*` returns `401`
- [ ] Normal signed-in user to every `/api/v1/admin/*` returns `403`
- [ ] Inactive `admin_users` row returns `403`
- [ ] Active admin with `aal1` (no MFA) returns `403 ADMIN_MFA_REQUIRED`
- [ ] Non-service-role user trying `UPDATE profiles SET account_status='active'` blocked by trigger (`42501`)
- [ ] Non-service-role user trying `INSERT/SELECT admin_users` or `admin_audit_logs` blocked by RLS
- [ ] `UPDATE` / `DELETE` on `admin_audit_logs` blocked by immutability trigger
- [ ] Suspended user's cached JWT rejected immediately after invalidation
- [ ] Secret/PII sanitizer strips keys/tokens/raw answers before audit log write
- [ ] Rate limiters enforce `429` + `Retry-After` on admin routes

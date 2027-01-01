-- 020_admin_security_and_audit.sql
-- Stage 3 Security Foundation for InterviewGPT Admin Panel.
-- LOCAL-ONLY draft migration. Do NOT apply to production without staging verification
-- and explicit approval. Idempotent and strictly additive (no destructive drops).

-- 1. Account status & last_seen_at columns on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'restricted')),
  ADD COLUMN IF NOT EXISTS account_status_reason text NULL,
  ADD COLUMN IF NOT EXISTS account_status_updated_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_account_status ON public.profiles(account_status);
CREATE INDEX IF NOT EXISTS idx_profiles_created_at_desc ON public.profiles(created_at DESC);

-- Extend guard_profile_sensitive_columns() so non-service-role clients cannot tamper
-- with account_status, account_status_reason, or account_status_updated_at.
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND current_user <> 'postgres' THEN
    IF NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.billing_past_due IS DISTINCT FROM OLD.billing_past_due
       OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
       OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
       OR NEW.last_stripe_event_at IS DISTINCT FROM OLD.last_stripe_event_at
       OR NEW.deletion_requested_at IS DISTINCT FROM OLD.deletion_requested_at
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.account_status_reason IS DISTINCT FROM OLD.account_status_reason
       OR NEW.account_status_updated_at IS DISTINCT FROM OLD.account_status_updated_at
       OR NEW.streak_days IS DISTINCT FROM OLD.streak_days
       OR NEW.last_active_date IS DISTINCT FROM OLD.last_active_date
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'permission denied: cannot modify protected profile columns'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. RBAC tables: admin_roles, admin_permissions, admin_role_permissions, admin_users
CREATE TABLE IF NOT EXISTS public.admin_roles (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_permissions (
  key text PRIMARY KEY,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  role_id uuid NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES public.admin_permissions(key) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.admin_roles(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  require_mfa boolean NOT NULL DEFAULT true,
  notes text NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_active ON public.admin_users(is_active);

-- 3. Append-only administrative audit logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_resource text NOT NULL,
  target_id text NULL,
  reason text NULL,
  previous_values jsonb NULL,
  new_values jsonb NULL,
  request_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_created ON public.admin_audit_logs(admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target ON public.admin_audit_logs(target_resource, target_id);

-- Immutability trigger: prevent UPDATE or DELETE on admin_audit_logs
CREATE OR REPLACE FUNCTION public.prevent_admin_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only: % is prohibited', TG_OP
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_immutable ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_admin_audit_log_mutation();

-- 4. Strict Row Level Security: zero direct anon/authenticated access; service_role only
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_roles FROM anon, authenticated;
REVOKE ALL ON public.admin_permissions FROM anon, authenticated;
REVOKE ALL ON public.admin_role_permissions FROM anon, authenticated;
REVOKE ALL ON public.admin_users FROM anon, authenticated;
REVOKE ALL ON public.admin_audit_logs FROM anon, authenticated;

DROP POLICY IF EXISTS "Service role manages admin roles" ON public.admin_roles;
CREATE POLICY "Service role manages admin roles" ON public.admin_roles
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages admin permissions" ON public.admin_permissions;
CREATE POLICY "Service role manages admin permissions" ON public.admin_permissions
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages admin role permissions" ON public.admin_role_permissions;
CREATE POLICY "Service role manages admin role permissions" ON public.admin_role_permissions
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages admin users" ON public.admin_users;
CREATE POLICY "Service role manages admin users" ON public.admin_users
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role inserts and reads audit logs" ON public.admin_audit_logs;
CREATE POLICY "Service role reads audit logs" ON public.admin_audit_logs
  FOR SELECT USING (auth.role() = 'service_role');
DROP POLICY IF EXISTS "Service role inserts audit logs" ON public.admin_audit_logs;
CREATE POLICY "Service role inserts audit logs" ON public.admin_audit_logs
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

-- 5. Seed SUPER_ADMIN role and Stage 3 + planned permission keys
INSERT INTO public.admin_roles (name, description)
VALUES
  ('SUPER_ADMIN', 'Full administrative access across InterviewGPT security, operations, and configuration.')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.admin_permissions (key, description)
VALUES
  ('security.read', 'View administrator accounts, roles, and permissions.'),
  ('security.write', 'Grant, update, activate, or deactivate administrator accounts.'),
  ('audit.read', 'View append-only administrative audit logs.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.admin_role_permissions (role_id, permission_key)
SELECT r.id, p.key
FROM public.admin_roles r
CROSS JOIN public.admin_permissions p
WHERE r.name = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- NOTE: Initial SUPER_ADMIN provisioning is intentionally NOT automated in this migration.
-- After verifying the owner's auth.users.id in Supabase Auth, run manually ONCE in SQL Editor:
--
--   INSERT INTO public.admin_users (user_id, role_id, is_active, require_mfa, notes)
--   SELECT '<OWNER_AUTH_USER_UUID>'::uuid, r.id, true, true, 'Initial SUPER_ADMIN bootstrap'
--   FROM public.admin_roles r
--   WHERE r.name = 'SUPER_ADMIN'
--   ON CONFLICT (user_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- 021_admin_platform_ai_billing.sql
-- Stage 4 additive schema: platform_settings, user_quota_overrides, promotional_access,
-- ai_usage_events, and stripe_transactions_mirror.
-- LOCAL-ONLY draft migration. Do NOT apply to any database without explicit approval.

-- 1. Authoritative non-secret platform configuration
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text NOT NULL DEFAULT '',
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Per-user quota overrides (consumed by server/src/services/entitlements.ts)
CREATE TABLE IF NOT EXISTS public.user_quota_overrides (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('evaluations_daily', 'mock_sessions_monthly', 'max_resumes')),
  limit_value integer NOT NULL CHECK (limit_value >= 0 AND limit_value <= 100000),
  expires_at timestamptz NULL,
  reason text NOT NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, metric)
);

CREATE INDEX IF NOT EXISTS idx_user_quota_overrides_user ON public.user_quota_overrides(user_id);

-- 3. Promotional Pro/Enterprise access (strictly separate from Stripe paid billing)
CREATE TABLE IF NOT EXISTS public.promotional_access (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_plan text NOT NULL CHECK (granted_plan IN ('pro', 'enterprise')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  reason text NOT NULL,
  granted_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_promotional_access_user_status ON public.promotional_access(user_id, status, expires_at);

-- 4. Persistent AI usage, cost, latency, and failover telemetry
CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('gemini', 'openai', 'local-test-stub')),
  model text NOT NULL,
  feature text NOT NULL,
  status text NOT NULL CHECK (status IN ('ok', 'error', 'rate_limited', 'timeout')),
  is_fallback boolean NOT NULL DEFAULT false,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  estimated_cost_usd numeric(10,6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  duration_ms integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  error_code text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_events_created ON public.ai_usage_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_provider_created ON public.ai_usage_events(provider, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_user_created ON public.ai_usage_events(user_id, created_at DESC);

-- 5. Read-only financial ledger populated solely by verified Stripe webhooks
CREATE TABLE IF NOT EXISTS public.stripe_transactions_mirror (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  stripe_event_id text NOT NULL UNIQUE,
  stripe_object_id text NOT NULL,
  stripe_customer_id text NULL,
  stripe_subscription_id text NULL,
  user_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  amount_minor integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'inr',
  status text NOT NULL CHECK (status IN ('paid', 'failed', 'refunded', 'partially_refunded', 'disputed', 'pending')),
  refunded_minor integer NOT NULL DEFAULT 0,
  dispute_status text NULL,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stripe_tx_occurred ON public.stripe_transactions_mirror(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_stripe_tx_status_occurred ON public.stripe_transactions_mirror(status, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_stripe_tx_user ON public.stripe_transactions_mirror(user_id);

-- 6. Strict RLS: zero direct anon/authenticated access; service_role only
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_quota_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotional_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_transactions_mirror ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_settings FROM anon, authenticated;
REVOKE ALL ON public.user_quota_overrides FROM anon, authenticated;
REVOKE ALL ON public.promotional_access FROM anon, authenticated;
REVOKE ALL ON public.ai_usage_events FROM anon, authenticated;
REVOKE ALL ON public.stripe_transactions_mirror FROM anon, authenticated;

DROP POLICY IF EXISTS "Service role manages platform settings" ON public.platform_settings;
CREATE POLICY "Service role manages platform settings" ON public.platform_settings
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages user quota overrides" ON public.user_quota_overrides;
CREATE POLICY "Service role manages user quota overrides" ON public.user_quota_overrides
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages promotional access" ON public.promotional_access;
CREATE POLICY "Service role manages promotional access" ON public.promotional_access
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages ai usage events" ON public.ai_usage_events;
CREATE POLICY "Service role manages ai usage events" ON public.ai_usage_events
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages stripe transactions mirror" ON public.stripe_transactions_mirror;
CREATE POLICY "Service role manages stripe transactions mirror" ON public.stripe_transactions_mirror
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

-- 7. Seed default non-secret platform settings
INSERT INTO public.platform_settings (key, value, description)
VALUES
  ('maintenance_mode', 'false'::jsonb, 'When true, non-admin mutation endpoints return 503 Maintenance.'),
  ('ai_emergency_stop', 'false'::jsonb, 'Emergency kill switch stopping all Gemini and OpenAI requests immediately.'),
  ('gemini_enabled', 'true'::jsonb, 'Enable Gemini as primary AI provider.'),
  ('openai_fallback_enabled', 'true'::jsonb, 'Enable OpenAI as fallback AI provider.'),
  ('daily_ai_budget_usd', '5'::jsonb, 'Soft/hard daily AI cost warning threshold in USD.'),
  ('monthly_ai_budget_usd', '50'::jsonb, 'Soft/hard monthly AI cost warning threshold in USD.'),
  ('plan_limits_free', '{"evaluationsPerDay":5,"mocksPerMonth":1,"maxResumes":1,"canAccessPremiumQuestions":false}'::jsonb, 'Authoritative Free plan entitlements.'),
  ('plan_limits_pro', '{"evaluationsPerDay":200,"mocksPerMonth":50,"maxResumes":20,"canAccessPremiumQuestions":true}'::jsonb, 'Authoritative Pro plan entitlements.'),
  ('feature_flags', '{"voicePractice":true,"companyPacks":true,"resumeDrills":true,"leaderboard":true}'::jsonb, 'Runtime feature toggles.')
ON CONFLICT (key) DO NOTHING;

-- 8. Seed Stage 4 permission keys and attach to SUPER_ADMIN
INSERT INTO public.admin_permissions (key, description)
VALUES
  ('dashboard.read', 'View admin dashboard KPIs and charts.'),
  ('users.read', 'View user directory, profiles, and activity summaries.'),
  ('users.write', 'Suspend, restrict, or reactivate user accounts.'),
  ('subscriptions.read', 'View paid and promotional subscriptions.'),
  ('subscriptions.write', 'Grant, extend, or revoke promotional Pro access.'),
  ('payments.read', 'View read-only Stripe transaction mirror and revenue summaries.'),
  ('ai.read', 'View AI usage, costs, latency, and quality reports.'),
  ('ai.write', 'Update AI provider toggles, budgets, and emergency kill switch.'),
  ('quotas.read', 'View plan entitlements, feature flags, and quota overrides.'),
  ('quotas.write', 'Edit plan limits, feature flags, maintenance mode, and user quota overrides.'),
  ('questions.read', 'View Question Bank CMS and version history.'),
  ('questions.write', 'Create, edit, transition, and archive questions.'),
  ('interviews.read', 'View redacted interview and evaluation operational metrics.'),
  ('leaderboard.read', 'View leaderboard entries and moderation reports.'),
  ('leaderboard.write', 'Moderate leaderboard display names and resolve reports.'),
  ('system.read', 'View system health checks and failed background jobs.'),
  ('system.write', 'Retry failed background jobs.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.admin_role_permissions (role_id, permission_key)
SELECT r.id, p.key
FROM public.admin_roles r
CROSS JOIN public.admin_permissions p
WHERE r.name = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_key) DO NOTHING;

NOTIFY pgrst, 'reload schema';

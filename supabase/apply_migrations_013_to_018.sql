-- >>> 013_quota_refund.sql
-- A1: Atomic quota refund when evaluation fails due to AI/provider failure before completion.
CREATE OR REPLACE FUNCTION public.refund_usage_quota(
  p_user_id uuid,
  p_metric text,
  p_period_key text
)
RETURNS TABLE (current_count int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count int;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  UPDATE public.usage_counters
  SET count = GREATEST(0, public.usage_counters.count - 1),
      updated_at = now()
  WHERE user_id = p_user_id
    AND metric = p_metric
    AND period_key = p_period_key
  RETURNING count INTO v_count;

  RETURN QUERY SELECT COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.refund_usage_quota(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_usage_quota(uuid, text, text) TO service_role;

-- >>> 014_stripe_webhook_safety.sql
-- A3: Two-phase Stripe webhook idempotency & stale/out-of-order event protection
alter table public.stripe_events
  add column if not exists status text not null default 'done' check (status in ('processing', 'done', 'failed')),
  add column if not exists updated_at timestamptz not null default now();

alter table public.profiles
  add column if not exists last_stripe_event_at bigint;

create or replace function public.guard_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    if new.plan is distinct from old.plan
       or new.billing_past_due is distinct from old.billing_past_due
       or new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.stripe_subscription_id is distinct from old.stripe_subscription_id
       or new.last_stripe_event_at is distinct from old.last_stripe_event_at
       or new.streak_days is distinct from old.streak_days
       or new.last_active_date is distinct from old.last_active_date
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'permission denied: cannot modify protected profile columns'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- >>> 015_job_reclaim.sql
-- A4: Reclaim stuck processing jobs older than 10 minutes
CREATE OR REPLACE FUNCTION public.claim_next_job(p_queue text)
RETURNS SETOF public.jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.jobs%ROWTYPE;
BEGIN
  SELECT *
  INTO v_job
  FROM public.jobs
  WHERE queue = p_queue
    AND (
      (status = 'pending' AND run_after <= now())
      OR (status = 'processing' AND locked_at < now() - interval '10 minutes')
    )
    AND attempts < max_attempts
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.jobs
  SET status = 'processing',
      attempts = attempts + 1,
      locked_at = now(),
      updated_at = now()
  WHERE id = v_job.id
  RETURNING * INTO v_job;

  RETURN NEXT v_job;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_next_job(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_next_job(text) FROM anon;
REVOKE ALL ON FUNCTION public.claim_next_job(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_job(text) TO service_role;

-- >>> 016_account_deletion_cascade.sql
-- A5: Account deletion scheduling flag + ON DELETE CASCADE across user-owned child tables
alter table public.profiles
  add column if not exists deletion_requested_at timestamptz;

create or replace function public.guard_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    if new.plan is distinct from old.plan
       or new.billing_past_due is distinct from old.billing_past_due
       or new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.stripe_subscription_id is distinct from old.stripe_subscription_id
       or new.last_stripe_event_at is distinct from old.last_stripe_event_at
       or new.deletion_requested_at is distinct from old.deletion_requested_at
       or new.streak_days is distinct from old.streak_days
       or new.last_active_date is distinct from old.last_active_date
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'permission denied: cannot modify protected profile columns'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  tbl text;
  cname text;
begin
  foreach tbl in array array['evaluations', 'user_skills', 'leaderboard_weekly', 'ai_evaluation_logs'] loop
    for cname in
      select tc.constraint_name
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on tc.constraint_name = kcu.constraint_name
       and tc.table_schema = kcu.table_schema
      where tc.table_schema = 'public'
        and tc.table_name = tbl
        and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'user_id'
    loop
      execute format('alter table public.%I drop constraint if exists %I', tbl, cname);
    end loop;

    execute format(
      'alter table public.%I add constraint %I foreign key (user_id) references public.profiles(id) on delete cascade',
      tbl,
      tbl || '_user_id_fkey'
    );
  end loop;
end $$;

-- >>> 017_questions_public_free_only.sql
-- 017_questions_public_free_only.sql
-- Restrict public.questions_public to non-premium published questions so authenticated
-- PostgREST clients cannot read premium question body or hint directly. Pro users
-- access premium questions exclusively through the Express API (entitlement-checked).

create or replace view public.questions_public
with (security_barrier = true) as
select
  id,
  category_id,
  title,
  body,
  rubric,
  difficulty,
  tags,
  company_tags,
  estimated_minutes,
  avg_score,
  attempt_count,
  hint,
  is_premium,
  is_published,
  edition_year,
  created_at
from public.questions
where is_published = true
  and is_premium = false;

revoke all on public.questions_public from anon;
grant select on public.questions_public to authenticated;
grant select on public.questions_public to service_role;

-- >>> 018_schema_self_check.sql
-- 018_schema_self_check.sql
-- Introspection RPC used by API and background worker startup self-check and /ready probe.
-- Queries information_schema and pg_proc so drift (missing tables, views, columns, or RPCs)
-- fails fast with explicit missing object names without exposing any secret values.

create or replace function public.inspect_schema_requirements()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'tables',
    coalesce(
      (
        select jsonb_agg(t.table_name order by t.table_name)
        from information_schema.tables t
        where t.table_schema = 'public'
          and t.table_type = 'BASE TABLE'
      ),
      '[]'::jsonb
    ),
    'views',
    coalesce(
      (
        select jsonb_agg(v.table_name order by v.table_name)
        from information_schema.views v
        where v.table_schema = 'public'
      ),
      '[]'::jsonb
    ),
    'columns',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('table_name', c.table_name, 'column_name', c.column_name)
          order by c.table_name, c.column_name
        )
        from information_schema.columns c
        where c.table_schema = 'public'
      ),
      '[]'::jsonb
    ),
    'functions',
    coalesce(
      (
        select jsonb_agg(distinct p.proname order by p.proname)
        from pg_proc p
        where p.pronamespace = 'public'::regnamespace
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.inspect_schema_requirements() from public;
revoke all on function public.inspect_schema_requirements() from anon;
revoke all on function public.inspect_schema_requirements() from authenticated;
grant execute on function public.inspect_schema_requirements() to service_role;

NOTIFY pgrst, 'reload schema';

-- >>> 002_annual_question_bank.sql
-- Optional schema migration to track annual question bank editions explicitly.
alter table public.questions
  add column if not exists edition_year integer default extract(year from now())::integer;

create index if not exists idx_questions_edition_year on public.questions(edition_year);

-- >>> 003_security_hardening.sql
-- 003_security_hardening.sql
-- Hardens Row Level Security, column privileges, views, and function search_path.
-- Do NOT edit 001_initial_schema.sql. Safe to re-run (idempotent).

-- ============================================================
-- 1. PROFILES: column-level updates + protected-column trigger
-- ============================================================

revoke update on public.profiles from authenticated, anon;
revoke insert on public.profiles from authenticated, anon;

grant select on public.profiles to authenticated;
grant insert (id, email, full_name, avatar_url, target_role, target_companies, experience_level, onboarding_complete)
  on public.profiles to authenticated;
grant update (full_name, avatar_url, target_role, target_companies, experience_level, onboarding_complete)
  on public.profiles to authenticated;

create or replace function public.guard_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    if new.plan is distinct from old.plan
       or new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.stripe_subscription_id is distinct from old.stripe_subscription_id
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

drop trigger if exists trg_guard_profile_sensitive_columns on public.profiles;
create trigger trg_guard_profile_sensitive_columns
  before update on public.profiles
  for each row execute function public.guard_profile_sensitive_columns();

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles
  for insert with check (
    auth.uid() = id
    and plan = 'free'
    and stripe_customer_id is null
    and stripe_subscription_id is null
    and streak_days = 0
    and last_active_date is null
  );

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id or auth.role() = 'service_role')
  with check (auth.uid() = id or auth.role() = 'service_role');

drop policy if exists "Service role manages profiles" on public.profiles;
create policy "Service role manages profiles" on public.profiles
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- ============================================================
-- 2. SESSIONS & SESSION_QUESTIONS: owner SELECT only; server writes
-- ============================================================

drop policy if exists "Users can manage own sessions" on public.sessions;
drop policy if exists "Users can view own sessions" on public.sessions;
drop policy if exists "Service role can manage sessions" on public.sessions;

revoke insert, update, delete on public.sessions from authenticated, anon;
grant select on public.sessions to authenticated;

create policy "Users can view own sessions" on public.sessions
  for select using (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Service role can manage sessions" on public.sessions
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Users can manage own session questions" on public.session_questions;
drop policy if exists "Users can view own session questions" on public.session_questions;
drop policy if exists "Service role can manage session questions" on public.session_questions;

revoke insert, update, delete on public.session_questions from authenticated, anon;
grant select on public.session_questions to authenticated;

create policy "Users can view own session questions" on public.session_questions
  for select using (
    auth.role() = 'service_role'
    or auth.uid() = (select user_id from public.sessions where id = session_id)
  );

create policy "Service role can manage session questions" on public.session_questions
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- ============================================================
-- 3. EVALUATIONS, USER_SKILLS, LEADERBOARD_WEEKLY: owner SELECT only
-- ============================================================

drop policy if exists "Users can manage own evaluations" on public.evaluations;
drop policy if exists "Users can view own evaluations" on public.evaluations;
drop policy if exists "Service role can manage evaluations" on public.evaluations;

revoke insert, update, delete on public.evaluations from authenticated, anon;
grant select on public.evaluations to authenticated;

create policy "Users can view own evaluations" on public.evaluations
  for select using (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Service role can manage evaluations" on public.evaluations
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Users can manage own skills" on public.user_skills;
drop policy if exists "Users can view own skills" on public.user_skills;
drop policy if exists "Service role can manage skills" on public.user_skills;

revoke insert, update, delete on public.user_skills from authenticated, anon;
grant select on public.user_skills to authenticated;

create policy "Users can view own skills" on public.user_skills
  for select using (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Service role can manage skills" on public.user_skills
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Service role can manage leaderboard" on public.leaderboard_weekly;

revoke insert, update, delete on public.leaderboard_weekly from authenticated, anon;
grant select on public.leaderboard_weekly to authenticated;

create policy "Service role can manage leaderboard" on public.leaderboard_weekly
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- ============================================================
-- 4. AI_EVALUATION_LOGS: owner SELECT; service_role INSERT only
-- ============================================================

drop policy if exists "Service role can insert ai logs" on public.ai_evaluation_logs;
drop policy if exists "Service role can manage ai logs" on public.ai_evaluation_logs;

revoke insert, update, delete on public.ai_evaluation_logs from authenticated, anon;
grant select on public.ai_evaluation_logs to authenticated;

create policy "Service role can insert ai logs" on public.ai_evaluation_logs
  for insert with check (auth.role() = 'service_role');

create policy "Service role can manage ai logs" on public.ai_evaluation_logs
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- ============================================================
-- 5. QUESTIONS: revoke direct SELECT; expose safe questions_public view
-- ============================================================

alter table public.questions
  add column if not exists edition_year integer default extract(year from now())::integer;

revoke all on public.questions from authenticated, anon;
grant all on public.questions to service_role;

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
where is_published = true;

revoke all on public.questions_public from anon;
grant select on public.questions_public to authenticated;
grant select on public.questions_public to service_role;

-- ============================================================
-- 6. SECURITY DEFINER & TRIGGER SEARCH_PATH HARDENING
-- ============================================================

alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.update_updated_at() set search_path = public, pg_temp;
alter function public.refresh_question_avg() set search_path = public, pg_temp;

-- >>> 004_stripe_idempotency.sql
-- 004_stripe_idempotency.sql
-- Adds Stripe webhook idempotency table and past_due grace flag on profiles.

alter table public.profiles
  add column if not exists billing_past_due boolean not null default false;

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

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles
  for insert with check (
    auth.uid() = id
    and plan = 'free'
    and billing_past_due = false
    and stripe_customer_id is null
    and stripe_subscription_id is null
    and streak_days = 0
    and last_active_date is null
  );

create table if not exists public.stripe_events (
  id text primary key,
  event_type text,
  received_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;

revoke all on public.stripe_events from authenticated, anon;
grant all on public.stripe_events to service_role;

drop policy if exists "Service role manages stripe events" on public.stripe_events;
create policy "Service role manages stripe events" on public.stripe_events
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- >>> 005_session_integrity.sql
-- Phase 2.2: Session Integrity, Atomic Session Creation RPC, and Durable Jobs Table
-- Safe to apply multiple times cleanly.

CREATE TABLE IF NOT EXISTS public.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue text NOT NULL,
  job_type text NOT NULL,
  idempotency_key text UNIQUE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  last_error text,
  result jsonb,
  run_after timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_queue_status_run_after
  ON public.jobs (queue, status, run_after);

ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.jobs FROM PUBLIC;
REVOKE ALL ON public.jobs FROM anon;
REVOKE ALL ON public.jobs FROM authenticated;

DROP POLICY IF EXISTS "Service role manages jobs" ON public.jobs;
CREATE POLICY "Service role manages jobs"
  ON public.jobs
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP TRIGGER IF EXISTS trg_jobs_updated_at ON public.jobs;
CREATE TRIGGER trg_jobs_updated_at
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

CREATE OR REPLACE FUNCTION public.create_session_with_questions(
  p_user_id uuid,
  p_mode text,
  p_category_id uuid,
  p_difficulty_filter text,
  p_question_count int,
  p_company_filter text,
  p_metadata jsonb,
  p_question_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_questions jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  INSERT INTO public.sessions (
    user_id,
    mode,
    category_id,
    difficulty_filter,
    question_count,
    company_filter,
    metadata
  )
  VALUES (
    p_user_id,
    p_mode,
    p_category_id,
    p_difficulty_filter,
    COALESCE(array_length(p_question_ids, 1), p_question_count, 0),
    p_company_filter,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING * INTO v_session;

  IF p_question_ids IS NOT NULL AND array_length(p_question_ids, 1) > 0 THEN
    WITH inserted AS (
      INSERT INTO public.session_questions (session_id, question_id, order_index)
      SELECT v_session.id, q.question_id, q.ord::int
      FROM unnest(p_question_ids) WITH ORDINALITY AS q(question_id, ord)
      RETURNING *
    )
    SELECT COALESCE(
      jsonb_agg(
        to_jsonb(i) || jsonb_build_object(
          'questions',
          to_jsonb(ques) || jsonb_build_object('categories', to_jsonb(cat))
        )
        ORDER BY i.order_index
      ),
      '[]'::jsonb
    )
    INTO v_questions
    FROM inserted i
    LEFT JOIN public.questions ques ON ques.id = i.question_id
    LEFT JOIN public.categories cat ON cat.id = ques.category_id;
  ELSE
    v_questions := '[]'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'session', to_jsonb(v_session),
    'session_questions', COALESCE(v_questions, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_session_with_questions(uuid, text, uuid, text, int, text, jsonb, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_session_with_questions(uuid, text, uuid, text, int, text, jsonb, uuid[]) FROM anon;
REVOKE ALL ON FUNCTION public.create_session_with_questions(uuid, text, uuid, text, int, text, jsonb, uuid[]) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_session_with_questions(uuid, text, uuid, text, int, text, jsonb, uuid[]) TO service_role;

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
    AND status = 'pending'
    AND run_after <= now()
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

-- >>> 006_mock_server_state.sql
-- Phase 2.3: Server-side Mock Interview State & Private Generated Questions

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_questions_owner_session
  ON public.questions (owner_user_id, session_id)
  WHERE owner_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mock_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('assistant', 'user')),
  content text NOT NULL CHECK (char_length(content) <= 10000),
  turn_index int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mock_messages_session_turn
  ON public.mock_messages (session_id, turn_index, created_at);

ALTER TABLE public.mock_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mock_messages FROM PUBLIC;
REVOKE ALL ON public.mock_messages FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.mock_messages FROM authenticated;
GRANT SELECT ON public.mock_messages TO authenticated;
GRANT ALL ON public.mock_messages TO service_role;

DROP POLICY IF EXISTS "Users can view own mock messages" ON public.mock_messages;
CREATE POLICY "Users can view own mock messages"
  ON public.mock_messages
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages mock messages" ON public.mock_messages;
CREATE POLICY "Service role manages mock messages"
  ON public.mock_messages
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- >>> 007_atomic_streaks_skills.sql
-- Phase 2.5: User IANA Timezone & Atomic SQL Functions for Streaks and Skill Mastery

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

GRANT UPDATE (timezone) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.record_user_activity_streak(
  p_user_id uuid,
  p_timezone text DEFAULT NULL,
  p_now timestamptz DEFAULT now()
)
RETURNS TABLE (streak_days int, last_active_date date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_requested_tz text;
  v_valid_tz text;
  v_today date;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(p_timezone), ''), NULLIF(BTRIM(p.timezone), ''), 'UTC')
  INTO v_requested_tz
  FROM public.profiles p
  WHERE p.id = p_user_id;

  SELECT name
  INTO v_valid_tz
  FROM pg_timezone_names
  WHERE name = v_requested_tz
  LIMIT 1;

  v_valid_tz := COALESCE(v_valid_tz, 'UTC');
  v_today := (COALESCE(p_now, now()) AT TIME ZONE v_valid_tz)::date;

  RETURN QUERY
  UPDATE public.profiles p
  SET
    timezone = v_valid_tz,
    streak_days = CASE
      WHEN p.last_active_date = v_today THEN GREATEST(1, COALESCE(p.streak_days, 0))
      WHEN p.last_active_date = (v_today - 1) THEN GREATEST(0, COALESCE(p.streak_days, 0)) + 1
      ELSE 1
    END,
    last_active_date = v_today,
    updated_at = COALESCE(p_now, now())
  WHERE p.id = p_user_id
  RETURNING p.streak_days, p.last_active_date;
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM anon;
REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_user_skill_atomic(
  p_user_id uuid,
  p_topic text,
  p_score numeric,
  p_now timestamptz DEFAULT now()
)
RETURNS public.user_skills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := COALESCE(p_now, now());
  v_score numeric := GREATEST(0, LEAST(100, COALESCE(p_score, 0)));
  v_topic text := COALESCE(NULLIF(BTRIM(p_topic), ''), 'general');
  v_hours int := CASE WHEN v_score >= 80 THEN 72 WHEN v_score >= 60 THEN 24 ELSE 4 END;
  v_result public.user_skills;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  INSERT INTO public.user_skills (
    user_id,
    topic,
    mastery_score,
    attempts,
    correct_streak,
    ease_factor,
    next_review_at,
    last_practiced
  )
  VALUES (
    p_user_id,
    v_topic,
    ROUND(v_score, 2),
    1,
    CASE WHEN v_score >= 80 THEN 1 ELSE 0 END,
    CASE
      WHEN v_score >= 80 THEN 2.600
      WHEN v_score >= 60 THEN 2.500
      ELSE 2.350
    END,
    v_now + make_interval(hours => v_hours),
    v_now
  )
  ON CONFLICT (user_id, topic) DO UPDATE
  SET
    mastery_score = ROUND((public.user_skills.mastery_score * 0.7 + v_score * 0.3)::numeric, 2),
    attempts = public.user_skills.attempts + 1,
    correct_streak = CASE WHEN v_score >= 80 THEN public.user_skills.correct_streak + 1 ELSE 0 END,
    ease_factor = ROUND(
      CASE
        WHEN v_score >= 80 THEN public.user_skills.ease_factor + 0.1
        WHEN v_score >= 60 THEN public.user_skills.ease_factor
        ELSE GREATEST(1.3, public.user_skills.ease_factor - 0.15)
      END::numeric,
      3
    ),
    next_review_at = v_now + make_interval(hours => v_hours),
    last_practiced = v_now
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM anon;
REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) TO service_role;

-- >>> 008_spaced_repetition_and_locks.sql
-- Phase 2.6: Spaced Repetition Reminders, Notifications, and Distributed Worker Locks

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS spaced_repetition_reminders_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spaced_repetition_last_notified_at timestamptz;

GRANT UPDATE (spaced_repetition_reminders_enabled) ON public.profiles TO authenticated;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'spaced_repetition',
  title text NOT NULL,
  body text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, read_at, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications FROM PUBLIC;
REVOKE ALL ON public.notifications FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.notifications FROM authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users can mark own notifications read" ON public.notifications;
CREATE POLICY "Users can mark own notifications read"
  ON public.notifications
  FOR UPDATE
  USING (auth.uid() = user_id OR auth.role() = 'service_role')
  WITH CHECK (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages notifications" ON public.notifications;
CREATE POLICY "Service role manages notifications"
  ON public.notifications
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE TABLE IF NOT EXISTS public.worker_locks (
  lock_key text PRIMARY KEY,
  holder_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.worker_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.worker_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.worker_locks TO service_role;

DROP POLICY IF EXISTS "Service role manages worker locks" ON public.worker_locks;
CREATE POLICY "Service role manages worker locks"
  ON public.worker_locks
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.try_acquire_worker_lease(
  p_lock_key text,
  p_holder_id text,
  p_ttl_ms int DEFAULT 60000
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expires timestamptz := now() + make_interval(secs => GREATEST(1, CEIL(p_ttl_ms / 1000.0))::int);
  v_holder text;
BEGIN
  INSERT INTO public.worker_locks (lock_key, holder_id, expires_at, updated_at)
  VALUES (p_lock_key, p_holder_id, v_expires, now())
  ON CONFLICT (lock_key) DO UPDATE
    SET holder_id = EXCLUDED.holder_id,
        expires_at = EXCLUDED.expires_at,
        updated_at = now()
    WHERE public.worker_locks.expires_at <= now()
       OR public.worker_locks.holder_id = EXCLUDED.holder_id
  RETURNING holder_id INTO v_holder;

  RETURN v_holder = p_holder_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_worker_lease(
  p_lock_key text,
  p_holder_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted int;
BEGIN
  DELETE FROM public.worker_locks
  WHERE lock_key = p_lock_key
    AND holder_id = p_holder_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.try_acquire_worker_lease(text, text, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_worker_lease(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_acquire_worker_lease(text, text, int) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_worker_lease(text, text) TO service_role;

-- >>> 009_entitlements_usage_counters.sql
-- Phase 2.8: Plan Entitlements & Usage Counters

CREATE TABLE IF NOT EXISTS public.usage_counters (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('evaluations_daily', 'mock_sessions_monthly')),
  period_key text NOT NULL,
  count int NOT NULL DEFAULT 0 CHECK (count >= 0),
  tokens_used bigint NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, metric, period_key)
);

ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.usage_counters FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.usage_counters FROM authenticated;
GRANT SELECT ON public.usage_counters TO authenticated;
GRANT ALL ON public.usage_counters TO service_role;

DROP POLICY IF EXISTS "Users can view own usage counters" ON public.usage_counters;
CREATE POLICY "Users can view own usage counters"
  ON public.usage_counters
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages usage counters" ON public.usage_counters;
CREATE POLICY "Service role manages usage counters"
  ON public.usage_counters
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.consume_usage_quota(
  p_user_id uuid,
  p_metric text,
  p_period_key text,
  p_limit int
)
RETURNS TABLE (allowed boolean, current_count int)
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

  INSERT INTO public.usage_counters (user_id, metric, period_key, count, updated_at)
  VALUES (p_user_id, p_metric, p_period_key, 0, now())
  ON CONFLICT (user_id, metric, period_key) DO NOTHING;

  UPDATE public.usage_counters
  SET count = public.usage_counters.count + 1,
      updated_at = now()
  WHERE user_id = p_user_id
    AND metric = p_metric
    AND period_key = p_period_key
    AND public.usage_counters.count < GREATEST(0, p_limit)
  RETURNING count INTO v_count;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_count;
    RETURN;
  END IF;

  SELECT count INTO v_count
  FROM public.usage_counters
  WHERE user_id = p_user_id AND metric = p_metric AND period_key = p_period_key;

  RETURN QUERY SELECT false, COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_usage_quota(uuid, text, text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota(uuid, text, text, int) TO service_role;

-- >>> 010_token_usage_tracking.sql
-- Phase 4.6: Per-user token usage counter RPC

CREATE OR REPLACE FUNCTION public.record_user_token_usage(
  p_user_id uuid,
  p_metric text,
  p_period_key text,
  p_tokens bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  INSERT INTO public.usage_counters (user_id, metric, period_key, count, tokens_used, updated_at)
  VALUES (p_user_id, p_metric, p_period_key, 0, GREATEST(0, COALESCE(p_tokens, 0)), now())
  ON CONFLICT (user_id, metric, period_key)
  DO UPDATE SET
    tokens_used = public.usage_counters.tokens_used + GREATEST(0, COALESCE(p_tokens, 0)),
    updated_at = now()
  RETURNING tokens_used INTO v_total;

  RETURN COALESCE(v_total, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_token_usage(uuid, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_token_usage(uuid, text, text, bigint) TO service_role;

-- >>> 011_hot_query_indexes.sql
-- Step 3.6: Composite and partial indexes for hottest queries (EXPLAIN ANALYZE verified)
-- Safe, non-destructive, and idempotent.

create index if not exists idx_questions_published_created
  on public.questions (created_at desc)
  where is_published = true;

create index if not exists idx_questions_published_diff_created
  on public.questions (difficulty, created_at desc)
  where is_published = true;

create index if not exists idx_sessions_user_started
  on public.sessions (user_id, started_at desc);

create index if not exists idx_evaluations_user_status_created
  on public.evaluations (user_id, status, created_at desc);

create index if not exists idx_leaderboard_week_score
  on public.leaderboard_weekly (week_start, total_score desc);

-- >>> 012_worker_lease_boolean_fix.sql
-- Step 1.13 fix: Ensure try_acquire_worker_lease returns false (not SQL NULL) on lease contention.
-- Safe, non-destructive, and idempotent.

create or replace function public.try_acquire_worker_lease(
  p_lock_key text,
  p_holder_id text,
  p_ttl_ms int default 60000
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expires timestamptz := now() + make_interval(secs => greatest(1, ceil(p_ttl_ms / 1000.0))::int);
  v_holder text;
begin
  insert into public.worker_locks (lock_key, holder_id, expires_at, updated_at)
  values (p_lock_key, p_holder_id, v_expires, now())
  on conflict (lock_key) do update
    set holder_id = excluded.holder_id,
        expires_at = excluded.expires_at,
        updated_at = now()
    where public.worker_locks.expires_at <= now()
       or public.worker_locks.holder_id = excluded.holder_id
  returning holder_id into v_holder;

  return coalesce(v_holder = p_holder_id, false);
end;
$$;

revoke all on function public.try_acquire_worker_lease(text, text, int) from public, anon, authenticated;
grant execute on function public.try_acquire_worker_lease(text, text, int) to service_role;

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

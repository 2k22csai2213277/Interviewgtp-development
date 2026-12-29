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

-- 019_leaderboard_privacy.sql
-- Adds strict opt-in visibility and optional public display name for the weekly leaderboard.
-- Default is opt-out (leaderboard_opt_in = false), so users appear as "Anonymous candidate"
-- until they explicitly opt in with a valid display name.
-- Safe to re-run (idempotent). Do NOT edit earlier migrations.

alter table public.profiles
  add column if not exists leaderboard_opt_in boolean not null default false,
  add column if not exists leaderboard_display_name text null;

alter table public.profiles
  drop constraint if exists profiles_leaderboard_display_name_check;

alter table public.profiles
  add constraint profiles_leaderboard_display_name_check check (
    leaderboard_display_name is null
    or (
      char_length(btrim(leaderboard_display_name)) between 2 and 32
      and leaderboard_display_name not like '%@%'
    )
  );

alter table public.profiles
  drop constraint if exists profiles_leaderboard_opt_in_requires_name_check;

alter table public.profiles
  add constraint profiles_leaderboard_opt_in_requires_name_check check (
    leaderboard_opt_in = false
    or (
      leaderboard_display_name is not null
      and char_length(btrim(leaderboard_display_name)) between 2 and 32
    )
  );

-- Align with 003_security_hardening.sql column-level update grants so authenticated users
-- can edit only their own opt-in flag and display name (RLS owner policy still applies).
grant update (leaderboard_opt_in, leaderboard_display_name)
  on public.profiles to authenticated;

comment on column public.profiles.leaderboard_opt_in is
  'When false (default), user appears as Anonymous candidate on the weekly leaderboard.';
comment on column public.profiles.leaderboard_display_name is
  'Optional public handle shown on the weekly leaderboard when opted in (2-32 chars, no @). Required when leaderboard_opt_in is true.';

notify pgrst, 'reload schema';

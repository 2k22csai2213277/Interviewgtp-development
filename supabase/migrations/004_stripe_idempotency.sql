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

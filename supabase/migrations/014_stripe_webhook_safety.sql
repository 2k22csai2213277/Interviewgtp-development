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

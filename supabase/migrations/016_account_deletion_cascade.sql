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

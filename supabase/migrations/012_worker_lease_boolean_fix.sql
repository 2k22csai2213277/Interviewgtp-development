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

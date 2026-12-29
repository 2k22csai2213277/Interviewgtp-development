-- Executable Postgres verification test for 015_job_reclaim.sql
do $$
declare
  fresh_id uuid := 'aaaa1111-1111-4111-8111-111111111111';
  stale_id uuid := 'bbbb2222-2222-4222-8222-222222222222';
  exhausted_id uuid := 'cccc3333-3333-4333-8333-333333333333';
  claimed_row public.jobs%ROWTYPE;
begin
  delete from public.jobs where id in (fresh_id, stale_id, exhausted_id);

  -- Fresh processing job locked 2m ago MUST NOT be reclaimed
  insert into public.jobs (id, queue, job_type, idempotency_key, status, attempts, max_attempts, locked_at, created_at)
  values (
    fresh_id,
    'sessions_reclaim_test',
    'mock_completion',
    'reclaim-test-fresh',
    'processing',
    1,
    5,
    now() - interval '2 minutes',
    now() - interval '30 minutes'
  );

  -- Stale processing job locked 11m ago with attempts < max_attempts MUST be reclaimed
  insert into public.jobs (id, queue, job_type, idempotency_key, status, attempts, max_attempts, locked_at, created_at)
  values (
    stale_id,
    'sessions_reclaim_test',
    'mock_completion',
    'reclaim-test-stale',
    'processing',
    1,
    5,
    now() - interval '11 minutes',
    now() - interval '20 minutes'
  );

  -- Exhausted stale job MUST NOT be reclaimed
  insert into public.jobs (id, queue, job_type, idempotency_key, status, attempts, max_attempts, locked_at, created_at)
  values (
    exhausted_id,
    'sessions_reclaim_test',
    'mock_completion',
    'reclaim-test-exhausted',
    'processing',
    5,
    5,
    now() - interval '20 minutes',
    now() - interval '40 minutes'
  );

  select * into claimed_row from public.claim_next_job('sessions_reclaim_test');
  if claimed_row.id is distinct from stale_id or claimed_row.attempts <> 2 then
    raise exception 'JOB RECLAIM REGRESSION: expected stale job % with attempts=2, got id=% attempts=%',
      stale_id, claimed_row.id, claimed_row.attempts;
  end if;

  -- Second claim must find nothing (fresh job not expired; exhausted skipped)
  select * into claimed_row from public.claim_next_job('sessions_reclaim_test');
  if found then
    raise exception 'JOB RECLAIM REGRESSION: fresh or exhausted job should not have been claimed (got id=%)', claimed_row.id;
  end if;

  delete from public.jobs where id in (fresh_id, stale_id, exhausted_id);
end $$;

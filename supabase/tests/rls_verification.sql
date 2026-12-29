-- Executable Postgres verification test for 003_security_hardening.sql
-- Simulates an authenticated Supabase session via JWT claims + role 'authenticated'.
-- Intended to run in CI against an ephemeral Postgres container with 001..003 applied.

do $$
declare
  test_user_id uuid := '11111111-1111-4111-8111-111111111111';
  test_question_id uuid := '22222222-2222-4222-8222-222222222222';
  test_premium_question_id uuid := '55555555-5555-4555-8555-555555555555';
  test_session_id uuid := '33333333-3333-4333-8333-333333333333';
  test_sq_id uuid := '44444444-4444-4444-8444-444444444444';
  caught boolean;
  updated_name text;
  premium_visible_count int;
begin
  -- Seed minimal records as superuser / migration owner
  insert into auth.users (id, email)
  values (test_user_id, 'rls-test@example.com')
  on conflict (id) do nothing;

  insert into public.profiles (id, email, full_name, plan)
  values (test_user_id, 'rls-test@example.com', 'Initial Name', 'free')
  on conflict (id) do update set plan = 'free', full_name = 'Initial Name';

  insert into public.questions (id, title, body, expected_answer, rubric, difficulty, is_published, is_premium, hint)
  values (
    test_question_id,
    'RLS Test Question',
    'Prompt body',
    'SECRET_EXPECTED_ANSWER_VALUE',
    '{}'::jsonb,
    'easy',
    true,
    false,
    'Free hint'
  )
  on conflict (id) do nothing;

  insert into public.questions (id, title, body, expected_answer, rubric, difficulty, is_published, is_premium, hint)
  values (
    test_premium_question_id,
    'RLS Premium Question',
    'PREMIUM_SECRET_BODY',
    'PREMIUM_SECRET_EXPECTED_ANSWER',
    '{}'::jsonb,
    'hard',
    true,
    true,
    'PREMIUM_SECRET_HINT'
  )
  on conflict (id) do nothing;

  insert into public.sessions (id, user_id, mode, status)
  values (test_session_id, test_user_id, 'practice', 'active')
  on conflict (id) do nothing;

  insert into public.session_questions (id, session_id, question_id, order_index)
  values (test_sq_id, test_session_id, test_question_id, 1)
  on conflict (id) do nothing;

  insert into public.evaluations (session_question_id, user_id, question_id, score, status)
  values (test_sq_id, test_user_id, test_question_id, 55, 'completed')
  on conflict (session_question_id) do nothing;

  -- Switch session context to 'authenticated' user
  perform set_config('request.jwt.claims', json_build_object('sub', test_user_id::text, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- (a) UPDATE profiles SET plan = 'pro' MUST FAIL
  caught := false;
  begin
    update public.profiles set plan = 'pro' where id = test_user_id;
  exception when insufficient_privilege then
    caught := true;
  end;
  if not caught then
    raise exception 'SECURITY REGRESSION: authenticated user was able to update profiles.plan';
  end if;

  -- (b) UPDATE evaluations SET score = 100 MUST FAIL
  caught := false;
  begin
    update public.evaluations set score = 100 where user_id = test_user_id;
  exception when insufficient_privilege then
    caught := true;
  end;
  if not caught then
    raise exception 'SECURITY REGRESSION: authenticated user was able to update evaluations.score';
  end if;

  -- (c) SELECT expected_answer FROM questions MUST FAIL
  caught := false;
  begin
    perform expected_answer from public.questions limit 1;
  exception when insufficient_privilege then
    caught := true;
  end;
  if not caught then
    raise exception 'SECURITY REGRESSION: authenticated user was able to select expected_answer from questions';
  end if;

  -- (d) INSERT INTO ai_evaluation_logs MUST FAIL
  caught := false;
  begin
    insert into public.ai_evaluation_logs (user_id, phase) values (test_user_id, 'forged');
  exception when insufficient_privilege then
    caught := true;
  end;
  if not caught then
    raise exception 'SECURITY REGRESSION: authenticated user was able to insert into ai_evaluation_logs';
  end if;

  -- Legitimate update (full_name) MUST SUCCEED
  update public.profiles set full_name = 'Updated Candidate' where id = test_user_id;
  select full_name into updated_name from public.profiles where id = test_user_id;
  if updated_name <> 'Updated Candidate' then
    raise exception 'Legitimate profile full_name update did not persist';
  end if;

  -- Safe view read MUST SUCCEED for non-premium questions and HIDE premium rows
  perform id, title from public.questions_public where id = test_question_id;

  select count(*) into premium_visible_count
  from public.questions_public
  where id = test_premium_question_id;
  if premium_visible_count <> 0 then
    raise exception 'SECURITY REGRESSION: free authenticated user received premium question via public.questions_public';
  end if;

  execute 'reset role';
end $$;

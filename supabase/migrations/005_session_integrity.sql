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

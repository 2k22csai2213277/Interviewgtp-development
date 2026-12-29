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

-- A1: Atomic quota refund when evaluation fails due to AI/provider failure before completion.
CREATE OR REPLACE FUNCTION public.refund_usage_quota(
  p_user_id uuid,
  p_metric text,
  p_period_key text
)
RETURNS TABLE (current_count int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count int;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  UPDATE public.usage_counters
  SET count = GREATEST(0, public.usage_counters.count - 1),
      updated_at = now()
  WHERE user_id = p_user_id
    AND metric = p_metric
    AND period_key = p_period_key
  RETURNING count INTO v_count;

  RETURN QUERY SELECT COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.refund_usage_quota(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_usage_quota(uuid, text, text) TO service_role;

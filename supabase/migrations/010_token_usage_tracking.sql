-- Phase 4.6: Per-user token usage counter RPC

CREATE OR REPLACE FUNCTION public.record_user_token_usage(
  p_user_id uuid,
  p_metric text,
  p_period_key text,
  p_tokens bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  INSERT INTO public.usage_counters (user_id, metric, period_key, count, tokens_used, updated_at)
  VALUES (p_user_id, p_metric, p_period_key, 0, GREATEST(0, COALESCE(p_tokens, 0)), now())
  ON CONFLICT (user_id, metric, period_key)
  DO UPDATE SET
    tokens_used = public.usage_counters.tokens_used + GREATEST(0, COALESCE(p_tokens, 0)),
    updated_at = now()
  RETURNING tokens_used INTO v_total;

  RETURN COALESCE(v_total, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_token_usage(uuid, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_token_usage(uuid, text, text, bigint) TO service_role;

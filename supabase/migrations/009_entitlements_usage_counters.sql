-- Phase 2.8: Plan Entitlements & Usage Counters

CREATE TABLE IF NOT EXISTS public.usage_counters (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('evaluations_daily', 'mock_sessions_monthly')),
  period_key text NOT NULL,
  count int NOT NULL DEFAULT 0 CHECK (count >= 0),
  tokens_used bigint NOT NULL DEFAULT 0 CHECK (tokens_used >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, metric, period_key)
);

ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.usage_counters FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.usage_counters FROM authenticated;
GRANT SELECT ON public.usage_counters TO authenticated;
GRANT ALL ON public.usage_counters TO service_role;

DROP POLICY IF EXISTS "Users can view own usage counters" ON public.usage_counters;
CREATE POLICY "Users can view own usage counters"
  ON public.usage_counters
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages usage counters" ON public.usage_counters;
CREATE POLICY "Service role manages usage counters"
  ON public.usage_counters
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.consume_usage_quota(
  p_user_id uuid,
  p_metric text,
  p_period_key text,
  p_limit int
)
RETURNS TABLE (allowed boolean, current_count int)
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

  INSERT INTO public.usage_counters (user_id, metric, period_key, count, updated_at)
  VALUES (p_user_id, p_metric, p_period_key, 0, now())
  ON CONFLICT (user_id, metric, period_key) DO NOTHING;

  UPDATE public.usage_counters
  SET count = public.usage_counters.count + 1,
      updated_at = now()
  WHERE user_id = p_user_id
    AND metric = p_metric
    AND period_key = p_period_key
    AND public.usage_counters.count < GREATEST(0, p_limit)
  RETURNING count INTO v_count;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_count;
    RETURN;
  END IF;

  SELECT count INTO v_count
  FROM public.usage_counters
  WHERE user_id = p_user_id AND metric = p_metric AND period_key = p_period_key;

  RETURN QUERY SELECT false, COALESCE(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_usage_quota(uuid, text, text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_usage_quota(uuid, text, text, int) TO service_role;

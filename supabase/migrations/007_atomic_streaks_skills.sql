-- Phase 2.5: User IANA Timezone & Atomic SQL Functions for Streaks and Skill Mastery

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

GRANT UPDATE (timezone) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.record_user_activity_streak(
  p_user_id uuid,
  p_timezone text DEFAULT NULL,
  p_now timestamptz DEFAULT now()
)
RETURNS TABLE (streak_days int, last_active_date date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_requested_tz text;
  v_valid_tz text;
  v_today date;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(p_timezone), ''), NULLIF(BTRIM(p.timezone), ''), 'UTC')
  INTO v_requested_tz
  FROM public.profiles p
  WHERE p.id = p_user_id;

  SELECT name
  INTO v_valid_tz
  FROM pg_timezone_names
  WHERE name = v_requested_tz
  LIMIT 1;

  v_valid_tz := COALESCE(v_valid_tz, 'UTC');
  v_today := (COALESCE(p_now, now()) AT TIME ZONE v_valid_tz)::date;

  RETURN QUERY
  UPDATE public.profiles p
  SET
    timezone = v_valid_tz,
    streak_days = CASE
      WHEN p.last_active_date = v_today THEN GREATEST(1, COALESCE(p.streak_days, 0))
      WHEN p.last_active_date = (v_today - 1) THEN GREATEST(0, COALESCE(p.streak_days, 0)) + 1
      ELSE 1
    END,
    last_active_date = v_today,
    updated_at = COALESCE(p_now, now())
  WHERE p.id = p_user_id
  RETURNING p.streak_days, p.last_active_date;
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM anon;
REVOKE ALL ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_activity_streak(uuid, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_user_skill_atomic(
  p_user_id uuid,
  p_topic text,
  p_score numeric,
  p_now timestamptz DEFAULT now()
)
RETURNS public.user_skills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := COALESCE(p_now, now());
  v_score numeric := GREATEST(0, LEAST(100, COALESCE(p_score, 0)));
  v_topic text := COALESCE(NULLIF(BTRIM(p_topic), ''), 'general');
  v_hours int := CASE WHEN v_score >= 80 THEN 72 WHEN v_score >= 60 THEN 24 ELSE 4 END;
  v_result public.user_skills;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  INSERT INTO public.user_skills (
    user_id,
    topic,
    mastery_score,
    attempts,
    correct_streak,
    ease_factor,
    next_review_at,
    last_practiced
  )
  VALUES (
    p_user_id,
    v_topic,
    ROUND(v_score, 2),
    1,
    CASE WHEN v_score >= 80 THEN 1 ELSE 0 END,
    CASE
      WHEN v_score >= 80 THEN 2.600
      WHEN v_score >= 60 THEN 2.500
      ELSE 2.350
    END,
    v_now + make_interval(hours => v_hours),
    v_now
  )
  ON CONFLICT (user_id, topic) DO UPDATE
  SET
    mastery_score = ROUND((public.user_skills.mastery_score * 0.7 + v_score * 0.3)::numeric, 2),
    attempts = public.user_skills.attempts + 1,
    correct_streak = CASE WHEN v_score >= 80 THEN public.user_skills.correct_streak + 1 ELSE 0 END,
    ease_factor = ROUND(
      CASE
        WHEN v_score >= 80 THEN public.user_skills.ease_factor + 0.1
        WHEN v_score >= 60 THEN public.user_skills.ease_factor
        ELSE GREATEST(1.3, public.user_skills.ease_factor - 0.15)
      END::numeric,
      3
    ),
    next_review_at = v_now + make_interval(hours => v_hours),
    last_practiced = v_now
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM anon;
REVOKE ALL ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_user_skill_atomic(uuid, text, numeric, timestamptz) TO service_role;

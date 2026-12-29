-- Phase 2.6: Spaced Repetition Reminders, Notifications, and Distributed Worker Locks

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS spaced_repetition_reminders_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spaced_repetition_last_notified_at timestamptz;

GRANT UPDATE (spaced_repetition_reminders_enabled) ON public.profiles TO authenticated;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'spaced_repetition',
  title text NOT NULL,
  body text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, read_at, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications FROM PUBLIC;
REVOKE ALL ON public.notifications FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.notifications FROM authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Users can mark own notifications read" ON public.notifications;
CREATE POLICY "Users can mark own notifications read"
  ON public.notifications
  FOR UPDATE
  USING (auth.uid() = user_id OR auth.role() = 'service_role')
  WITH CHECK (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages notifications" ON public.notifications;
CREATE POLICY "Service role manages notifications"
  ON public.notifications
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE TABLE IF NOT EXISTS public.worker_locks (
  lock_key text PRIMARY KEY,
  holder_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.worker_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.worker_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.worker_locks TO service_role;

DROP POLICY IF EXISTS "Service role manages worker locks" ON public.worker_locks;
CREATE POLICY "Service role manages worker locks"
  ON public.worker_locks
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.try_acquire_worker_lease(
  p_lock_key text,
  p_holder_id text,
  p_ttl_ms int DEFAULT 60000
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_expires timestamptz := now() + make_interval(secs => GREATEST(1, CEIL(p_ttl_ms / 1000.0))::int);
  v_holder text;
BEGIN
  INSERT INTO public.worker_locks (lock_key, holder_id, expires_at, updated_at)
  VALUES (p_lock_key, p_holder_id, v_expires, now())
  ON CONFLICT (lock_key) DO UPDATE
    SET holder_id = EXCLUDED.holder_id,
        expires_at = EXCLUDED.expires_at,
        updated_at = now()
    WHERE public.worker_locks.expires_at <= now()
       OR public.worker_locks.holder_id = EXCLUDED.holder_id
  RETURNING holder_id INTO v_holder;

  RETURN v_holder = p_holder_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_worker_lease(
  p_lock_key text,
  p_holder_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted int;
BEGIN
  DELETE FROM public.worker_locks
  WHERE lock_key = p_lock_key
    AND holder_id = p_holder_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.try_acquire_worker_lease(text, text, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_worker_lease(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_acquire_worker_lease(text, text, int) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_worker_lease(text, text) TO service_role;

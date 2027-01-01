-- 023_admin_moderation_and_support.sql
-- Stage 4 additive schema: leaderboard moderation reports table.
-- LOCAL-ONLY draft migration. Do NOT apply to any database without explicit approval.

CREATE TABLE IF NOT EXISTS public.leaderboard_reports (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_name text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution_note text NULL,
  resolved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_reports_status_created
  ON public.leaderboard_reports(status, created_at DESC);

ALTER TABLE public.leaderboard_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_reports FROM anon, authenticated;

DROP POLICY IF EXISTS "Service role manages leaderboard reports" ON public.leaderboard_reports;
CREATE POLICY "Service role manages leaderboard reports" ON public.leaderboard_reports
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

NOTIFY pgrst, 'reload schema';

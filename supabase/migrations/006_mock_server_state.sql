-- Phase 2.3: Server-side Mock Interview State & Private Generated Questions

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_questions_owner_session
  ON public.questions (owner_user_id, session_id)
  WHERE owner_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mock_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('assistant', 'user')),
  content text NOT NULL CHECK (char_length(content) <= 10000),
  turn_index int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mock_messages_session_turn
  ON public.mock_messages (session_id, turn_index, created_at);

ALTER TABLE public.mock_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mock_messages FROM PUBLIC;
REVOKE ALL ON public.mock_messages FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.mock_messages FROM authenticated;
GRANT SELECT ON public.mock_messages TO authenticated;
GRANT ALL ON public.mock_messages TO service_role;

DROP POLICY IF EXISTS "Users can view own mock messages" ON public.mock_messages;
CREATE POLICY "Users can view own mock messages"
  ON public.mock_messages
  FOR SELECT
  USING (auth.uid() = user_id OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role manages mock messages" ON public.mock_messages;
CREATE POLICY "Service role manages mock messages"
  ON public.mock_messages
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

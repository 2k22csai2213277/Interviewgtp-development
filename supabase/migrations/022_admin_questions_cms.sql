-- 022_admin_questions_cms.sql
-- Stage 4 additive schema: workflow_status + versioning history for Question Bank CMS.
-- LOCAL-ONLY draft migration. Do NOT apply to any database without explicit approval.

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS workflow_status text NOT NULL DEFAULT 'published'
    CHECK (workflow_status IN ('draft', 'review', 'published', 'archived')),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.questions
SET workflow_status = 'draft'
WHERE is_published = false AND workflow_status = 'published';

CREATE INDEX IF NOT EXISTS idx_questions_workflow_status ON public.questions(workflow_status);
CREATE INDEX IF NOT EXISTS idx_questions_workflow_diff_cat
  ON public.questions(workflow_status, difficulty, category_id);

CREATE TABLE IF NOT EXISTS public.question_versions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number >= 1),
  snapshot jsonb NOT NULL,
  change_summary text NULL,
  changed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_question_versions_q_ver
  ON public.question_versions(question_id, version_number DESC);

ALTER TABLE public.question_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.question_versions FROM anon, authenticated;

DROP POLICY IF EXISTS "Service role manages question versions" ON public.question_versions;
CREATE POLICY "Service role manages question versions" ON public.question_versions
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

NOTIFY pgrst, 'reload schema';

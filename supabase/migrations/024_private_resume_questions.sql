-- Apply before deploying the new API. A reserved tag also protects rolling upgrades.
alter table public.questions add column if not exists is_resume_question boolean not null default false;

update public.questions
set is_resume_question = true, is_published = false, workflow_status = 'draft'
where tags @> array['resume']::text[] and session_id is null;

-- Resume records are user-editable. Require corroboration from a matching interview.
with owners as (
  select sq.question_id, min(s.user_id::text)::uuid as owner_id
  from public.sessions s
  join public.session_questions sq on sq.session_id = s.id
  join public.resumes r on r.id::text = s.metadata->>'resumeId' and r.user_id = s.user_id
  where sq.question_id = any(r.generated_question_ids)
  group by sq.question_id having count(distinct s.user_id) = 1
)
update public.questions q set owner_user_id = o.owner_id
from owners o where q.id = o.question_id and q.is_resume_question and q.owner_user_id is null;

update public.questions set is_published = false where owner_user_id is not null;
alter table public.questions drop constraint if exists private_questions_unpublished;
alter table public.questions add constraint private_questions_unpublished
  check (is_published is not true or (owner_user_id is null and not is_resume_question
    and not coalesce(tags @> array['resume']::text[], false)));
create index if not exists questions_resume_owner on public.questions(owner_user_id, created_at desc)
  where is_resume_question;

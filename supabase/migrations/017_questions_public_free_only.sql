-- 017_questions_public_free_only.sql
-- Restrict public.questions_public to non-premium published questions so authenticated
-- PostgREST clients cannot read premium question body or hint directly. Pro users
-- access premium questions exclusively through the Express API (entitlement-checked).

create or replace view public.questions_public
with (security_barrier = true) as
select
  id,
  category_id,
  title,
  body,
  rubric,
  difficulty,
  tags,
  company_tags,
  estimated_minutes,
  avg_score,
  attempt_count,
  hint,
  is_premium,
  is_published,
  edition_year,
  created_at
from public.questions
where is_published = true
  and is_premium = false;

revoke all on public.questions_public from anon;
grant select on public.questions_public to authenticated;
grant select on public.questions_public to service_role;

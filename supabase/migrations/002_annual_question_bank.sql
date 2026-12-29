-- Optional schema migration to track annual question bank editions explicitly.
alter table public.questions
  add column if not exists edition_year integer default extract(year from now())::integer;

create index if not exists idx_questions_edition_year on public.questions(edition_year);

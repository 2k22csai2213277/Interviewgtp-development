-- InterviewGPT initial Supabase schema
-- PostgreSQL 15 + Supabase Auth/Storage/Realtimesafe tables

create extension if not exists "uuid-ossp";
create extension if not exists "vector";

create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text not null,
  full_name text,
  avatar_url text,
  plan text not null default 'free' check (plan in ('free', 'pro', 'enterprise')),
  streak_days integer not null default 0,
  last_active_date date,
  stripe_customer_id text,
  stripe_subscription_id text,
  onboarding_complete boolean default false,
  target_companies text[],
  target_role text,
  experience_level text check (experience_level in ('fresher', 'junior', 'mid', 'senior')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.categories (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  slug text not null unique,
  icon text,
  color text,
  type text not null check (type in ('technical', 'behavioral', 'hr', 'domain')),
  display_order integer default 0
);

create table public.questions (
  id uuid primary key default uuid_generate_v4(),
  category_id uuid references public.categories on delete cascade,
  title text not null,
  body text,
  expected_answer text not null,
  rubric jsonb not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  tags text[],
  company_tags text[],
  estimated_minutes integer default 5,
  avg_score numeric(5,2) default 0,
  attempt_count integer default 0,
  hint text,
  model_answer_summary text,
  embedding vector(1536),
  is_premium boolean default false,
  is_published boolean default true,
  created_at timestamptz default now()
);

create table public.sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles on delete cascade not null,
  mode text not null check (mode in ('practice', 'mock', 'voice', 'code', 'timed_challenge')),
  category_id uuid references public.categories,
  company_filter text,
  difficulty_filter text,
  question_count integer default 5,
  overall_score numeric(5,2),
  time_taken_secs integer,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  metadata jsonb,
  started_at timestamptz default now(),
  completed_at timestamptz
);

create table public.session_questions (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid references public.sessions on delete cascade not null,
  question_id uuid references public.questions not null,
  user_answer text,
  voice_transcript text,
  code_answer text,
  time_spent_secs integer,
  hints_used integer default 0,
  order_index integer not null,
  submitted_at timestamptz
);

create table public.evaluations (
  id uuid primary key default uuid_generate_v4(),
  session_question_id uuid references public.session_questions on delete cascade unique,
  user_id uuid references public.profiles not null,
  question_id uuid references public.questions not null,
  score numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  status text not null default 'completed' check (status in ('completed', 'failed')),
  rubric_breakdown jsonb not null default '{}'::jsonb,
  strengths text not null default '',
  gaps text not null default '',
  suggestions jsonb not null default '[]'::jsonb,
  model_answer_hint text,
  semantic_similarity numeric(4,3),
  model_used text not null default 'gpt-4o',
  processing_ms integer,
  error_message text,
  created_at timestamptz default now()
);

create table public.user_skills (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles not null,
  topic text not null,
  mastery_score numeric(5,2) default 0 check (mastery_score >= 0 and mastery_score <= 100),
  attempts integer default 0,
  correct_streak integer default 0,
  next_review_at timestamptz default now(),
  ease_factor numeric(4,3) default 2.5,
  last_practiced timestamptz,
  unique (user_id, topic)
);

create table public.resumes (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles on delete cascade not null,
  file_url text not null,
  file_name text not null,
  extracted_skills text[],
  extracted_experience jsonb,
  generated_question_ids uuid[],
  created_at timestamptz default now()
);

create table public.leaderboard_weekly (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles not null,
  username text not null,
  avatar_url text,
  total_score numeric(10,2) default 0,
  sessions_completed integer default 0,
  week_start date not null,
  rank integer
);

create table public.ai_evaluation_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles,
  session_question_id uuid references public.session_questions on delete set null,
  question_id uuid references public.questions on delete set null,
  phase text not null,
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  error text,
  model_used text,
  processing_ms integer,
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.questions enable row level security;
alter table public.sessions enable row level security;
alter table public.session_questions enable row level security;
alter table public.evaluations enable row level security;
alter table public.user_skills enable row level security;
alter table public.resumes enable row level security;
alter table public.leaderboard_weekly enable row level security;
alter table public.ai_evaluation_logs enable row level security;

create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

create policy "Categories are readable by all" on public.categories
  for select using (true);

create policy "Questions are readable by authenticated users" on public.questions
  for select using (auth.role() = 'authenticated' and is_published = true);
create policy "Server can manage generated questions" on public.questions
  for all using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy "Users can manage own sessions" on public.sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users can manage own session questions" on public.session_questions
  for all using (
    auth.uid() = (select user_id from public.sessions where id = session_id)
  ) with check (
    auth.uid() = (select user_id from public.sessions where id = session_id)
  );

create policy "Users can manage own evaluations" on public.evaluations
  for all using (auth.uid() = user_id or auth.role() = 'service_role')
  with check (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Users can manage own skills" on public.user_skills
  for all using (auth.uid() = user_id or auth.role() = 'service_role')
  with check (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Users can manage own resumes" on public.resumes
  for all using (auth.uid() = user_id or auth.role() = 'service_role')
  with check (auth.uid() = user_id or auth.role() = 'service_role');

create policy "Leaderboard readable by authenticated users" on public.leaderboard_weekly
  for select using (auth.role() = 'authenticated');

create policy "Users can view own ai logs" on public.ai_evaluation_logs
  for select using (auth.uid() = user_id or auth.role() = 'service_role');
create policy "Service role can insert ai logs" on public.ai_evaluation_logs
  for insert with check (true);

create index idx_questions_category on public.questions(category_id);
create index idx_questions_difficulty on public.questions(difficulty);
create index idx_questions_company_tags on public.questions using gin(company_tags);
create index idx_questions_tags on public.questions using gin(tags);
create index idx_questions_embedding on public.questions using ivfflat (embedding vector_cosine_ops) with (lists = 100);
create index idx_sessions_user on public.sessions(user_id);
create index idx_sessions_status on public.sessions(user_id, status);
create index idx_session_questions_session on public.session_questions(session_id, order_index);
create index idx_evaluations_user on public.evaluations(user_id);
create index idx_user_skills_review on public.user_skills(user_id, next_review_at);
create index idx_resumes_user on public.resumes(user_id);
create index idx_leaderboard_week on public.leaderboard_weekly(week_start, rank);
create index idx_ai_logs_user_created on public.ai_evaluation_logs(user_id, created_at desc);

create or replace function public.update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.update_updated_at();

create or replace function public.refresh_question_avg()
returns trigger as $$
begin
  if new.status = 'completed' and new.score is not null then
    update public.questions
    set avg_score = (
      select avg(score) from public.evaluations
      where question_id = new.question_id and status = 'completed' and score is not null
    ),
    attempt_count = attempt_count + 1
    where id = new.question_id;
  end if;
  return new;
end;
$$ language plpgsql;

create trigger trg_update_question_avg
  after insert on public.evaluations
  for each row execute function public.refresh_question_avg();

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 10485760, array['application/pdf'])
on conflict (id) do update
set file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can upload own resume PDFs" on storage.objects
  for insert with check (
    bucket_id = 'resumes'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can read own resume PDFs" on storage.objects
  for select using (
    bucket_id = 'resumes'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Server can manage resume PDFs" on storage.objects
  for all using (bucket_id = 'resumes' and auth.role() = 'service_role')
  with check (bucket_id = 'resumes' and auth.role() = 'service_role');

alter publication supabase_realtime add table public.evaluations;

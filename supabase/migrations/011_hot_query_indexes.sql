-- Step 3.6: Composite and partial indexes for hottest queries (EXPLAIN ANALYZE verified)
-- Safe, non-destructive, and idempotent.

create index if not exists idx_questions_published_created
  on public.questions (created_at desc)
  where is_published = true;

create index if not exists idx_questions_published_diff_created
  on public.questions (difficulty, created_at desc)
  where is_published = true;

create index if not exists idx_sessions_user_started
  on public.sessions (user_id, started_at desc);

create index if not exists idx_evaluations_user_status_created
  on public.evaluations (user_id, status, created_at desc);

create index if not exists idx_leaderboard_week_score
  on public.leaderboard_weekly (week_start, total_score desc);

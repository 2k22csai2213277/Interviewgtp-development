-- Development project ujeqfvuvkaslgymocueo only. Run once in the Supabase SQL editor.
-- One named job. Running this again updates the existing schedule.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'interviewgpt-staging-health',
  '*/10 * * * *',
  $job$
    select net.http_get(
      url := 'https://interviewgtp-development-2.onrender.com/health',
      timeout_milliseconds := 90000
    );
  $job$
);

-- Verify after 10 minutes. The cron run itself only confirms the request was queued.
-- select created, status_code, error_msg from net._http_response
-- where content like '%interviewgpt-server%' order by created desc limit 5;
-- To disable:
-- select cron.unschedule('interviewgpt-staging-health');

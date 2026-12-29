-- 018_schema_self_check.sql
-- Introspection RPC used by API and background worker startup self-check and /ready probe.
-- Queries information_schema and pg_proc so drift (missing tables, views, columns, or RPCs)
-- fails fast with explicit missing object names without exposing any secret values.

create or replace function public.inspect_schema_requirements()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'tables',
    coalesce(
      (
        select jsonb_agg(t.table_name order by t.table_name)
        from information_schema.tables t
        where t.table_schema = 'public'
          and t.table_type = 'BASE TABLE'
      ),
      '[]'::jsonb
    ),
    'views',
    coalesce(
      (
        select jsonb_agg(v.table_name order by v.table_name)
        from information_schema.views v
        where v.table_schema = 'public'
      ),
      '[]'::jsonb
    ),
    'columns',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('table_name', c.table_name, 'column_name', c.column_name)
          order by c.table_name, c.column_name
        )
        from information_schema.columns c
        where c.table_schema = 'public'
      ),
      '[]'::jsonb
    ),
    'functions',
    coalesce(
      (
        select jsonb_agg(distinct p.proname order by p.proname)
        from pg_proc p
        where p.pronamespace = 'public'::regnamespace
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.inspect_schema_requirements() from public;
revoke all on function public.inspect_schema_requirements() from anon;
revoke all on function public.inspect_schema_requirements() from authenticated;
grant execute on function public.inspect_schema_requirements() to service_role;

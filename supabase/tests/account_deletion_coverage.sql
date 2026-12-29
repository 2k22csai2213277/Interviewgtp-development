-- Executable Postgres verification test for A5:
-- Fails if any table in public schema has a user_id column not covered by ON DELETE CASCADE.
do $$
declare
  missing_tables text[];
begin
  select array_agg(c.table_name order by c.table_name)
  into missing_tables
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.column_name = 'user_id'
    and c.table_name in (
      select t.table_name
      from information_schema.tables t
      where t.table_schema = 'public'
        and t.table_type = 'BASE TABLE'
    )
    and not exists (
      select 1
      from information_schema.table_constraints tc
      join information_schema.key_column_usage kcu
        on tc.constraint_name = kcu.constraint_name
       and tc.table_schema = kcu.table_schema
      join information_schema.referential_constraints rc
        on tc.constraint_name = rc.constraint_name
       and tc.table_schema = rc.constraint_schema
      where tc.table_schema = 'public'
        and tc.table_name = c.table_name
        and tc.constraint_type = 'FOREIGN KEY'
        and kcu.column_name = 'user_id'
        and rc.delete_rule = 'CASCADE'
    );

  if coalesce(array_length(missing_tables, 1), 0) > 0 then
    raise exception 'ACCOUNT DELETION REGRESSION: tables with user_id missing ON DELETE CASCADE: %',
      array_to_string(missing_tables, ', ');
  end if;
end $$;

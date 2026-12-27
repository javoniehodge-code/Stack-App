-- Regression tests for 20261217000000_pick_limits.sql (PL-1): a stack can have up to 20 picks and a subheading up to
-- 350 characters (150 until 20270110000000_typed_links_dont_count.sql, 500 until 20270112000000_subheading_350.sql), on writing (publish and applying an edit go through the same check). Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/pick_limits.test.sql

begin;

create function pg_temp.refused(p jsonb, msg text) returns boolean language plpgsql as $$
begin
  perform public.normalize_sections(p);
  return false;
exception when invalid_parameter_value then
  return sqlerrm like '%' || msg || '%';
end $$;
create function pg_temp.one(lines jsonb) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('label', '', 'lines', lines)) $$;
create function pg_temp.picks(n int, note text default null) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('text', 'Pick ' || i, 'format', 'num') || coalesce(jsonb_build_object('note', note), '{}')), '[]'::jsonb)
  from generate_series(1, n) i $$;

-- 1. 20 picks, each with a 350-character subheading, are accepted, and kept whole.
do $$
declare n record;
begin
  select * into n from public.normalize_sections(pg_temp.one(pg_temp.picks(20, repeat('s', 350))));
  if n.line_count <> 20 or (n.sections -> 0 -> 'lines' -> 19 ->> 'note') <> repeat('s', 350) then
    raise exception 'FAIL 1: 20 picks with 350-character subheadings were not kept (% picks)', n.line_count;
  end if;
end $$;

-- 2. 21 picks, or a 351-character subheading, are refused with the new numbers in the message.
do $$ begin
  if not pg_temp.refused(pg_temp.one(pg_temp.picks(21)), 'a stack can have at most 20 items')
     or not pg_temp.refused(pg_temp.one(pg_temp.picks(1, repeat('s', 351))), 'item subheadings are limited to 350 characters') then
    raise exception 'FAIL 2: 21 picks or a 351-character subheading was not refused as expected';
  end if;
end $$;

-- 3. 20 picks split across sections count together; 21 the same way is refused.
do $$ begin
  if pg_temp.refused(pg_temp.one(pg_temp.picks(10)) || jsonb_build_array(jsonb_build_object('label', 'B', 'lines', pg_temp.picks(10))), '')
     or not pg_temp.refused(pg_temp.one(pg_temp.picks(10)) || jsonb_build_array(jsonb_build_object('label', 'B', 'lines', pg_temp.picks(11))), 'at most 20 items') then
    raise exception 'FAIL 3: picks across sections were not counted together';
  end if;
end $$;

select 'all pick limits checks passed' as result;
rollback;

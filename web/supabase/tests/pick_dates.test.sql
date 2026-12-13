-- Regression tests for 20261219000000_pick_dates.sql (DT-1): a pick's `when` is kept and checked. Run only on a
-- disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/pick_dates.test.sql

begin;

create function pg_temp.norm(p jsonb) returns jsonb language sql as $$ select n.sections from public.normalize_sections(p) n $$;
create function pg_temp.one(w jsonb) returns jsonb language sql as $$
  select (pg_temp.norm(jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(
    jsonb_build_object('text', 'A pick', 'format', 'num') || case when w is null then '{}'::jsonb else jsonb_build_object('when', w) end))))) -> 0 -> 'lines' -> 0 -> 'when' $$;

-- 1. A date, a date and start, a date with start and end are kept as they are.
do $$ begin
  if pg_temp.one('{"date":"2026-12-19"}') is distinct from '{"date":"2026-12-19"}'::jsonb
     or pg_temp.one('{"date":"2026-12-19","start":"09:00"}') is distinct from '{"date":"2026-12-19","start":"09:00"}'::jsonb
     or pg_temp.one('{"date":"2026-12-19","start":"19:00","end":"21:00"}') is distinct from '{"date":"2026-12-19","start":"19:00","end":"21:00"}'::jsonb
     or pg_temp.one('{"date":"2028-02-29","start":"00:00","end":"23:59"}') is distinct from '{"date":"2028-02-29","start":"00:00","end":"23:59"}'::jsonb then
    raise exception 'FAIL 1: a good date or time was not kept';
  end if;
end $$;

-- 2. A bad date drops the whole `when`: not a date, a month 13, Feb 30 (not a leap year's 29th either), a wrong shape.
do $$ begin
  if pg_temp.one('{"date":"2026-13-45","start":"10:00"}') is not null or pg_temp.one('{"date":"2026-02-30"}') is not null
     or pg_temp.one('{"date":"2027-02-29"}') is not null or pg_temp.one('{"date":"19-12-2026"}') is not null
     or pg_temp.one('{"date":"2026-12-19T10:00"}') is not null or pg_temp.one('{"start":"10:00"}') is not null
     or pg_temp.one('"2026-12-19"') is not null then
    raise exception 'FAIL 2: a bad date was kept';
  end if;
end $$;

-- 3. A bad start or end is dropped (the date stays); an end without a start is dropped.
do $$ begin
  if pg_temp.one('{"date":"2026-12-19","start":"25:00","end":"26:00"}') is distinct from '{"date":"2026-12-19"}'::jsonb
     or pg_temp.one('{"date":"2026-12-19","start":"9:00"}') is distinct from '{"date":"2026-12-19"}'::jsonb
     or pg_temp.one('{"date":"2026-12-19","start":"19:00","end":"9pm"}') is distinct from '{"date":"2026-12-19","start":"19:00"}'::jsonb
     or pg_temp.one('{"date":"2026-12-19","end":"21:00"}') is distinct from '{"date":"2026-12-19"}'::jsonb then
    raise exception 'FAIL 3: a bad time was not dropped as expected';
  end if;
end $$;

-- 4. A pick without `when` has none (and `when: null` none either).
do $$ begin
  if pg_temp.one(null) is not null or pg_temp.one('null') is not null then
    raise exception 'FAIL 4: a pick without a date got one';
  end if;
end $$;

select 'all pick dates checks passed' as result;
rollback;

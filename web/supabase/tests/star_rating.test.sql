-- Regression tests for 20270115000000_star_rating.sql: an item can have one star rating ("1 star" ... "5 stars"),
-- which counts as one of its 3 tags; Free still shares the price group. Both rules ignore letter case. Run only on a disposable test database that
-- has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/star_rating.test.sql

begin;

create function pg_temp.refused(p jsonb, msg text) returns boolean language plpgsql as $$
begin
  perform public.normalize_sections(p);
  return false;
exception when invalid_parameter_value then
  return sqlerrm like '%' || msg || '%';
end $$;
create function pg_temp.tags(t jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(jsonb_build_object('text', 'x', 'tags', t)))) $$;

-- SR-1. Every rating from 1 to 5 is kept, beside other tags.
do $$
declare r text;
begin
  foreach r in array array['1 star', '2 stars', '3 stars', '4 stars', '5 stars'] loop
    if (select sections -> 0 -> 'lines' -> 0 -> 'tags' from public.normalize_sections(pg_temp.tags(jsonb_build_array('Must do', r, '$'))))
       <> jsonb_build_array('Must do', r, '$') then
      raise exception 'SR-1 failed for %', r;
    end if;
  end loop;
end $$;

-- SR-2. Two ratings are refused; a rating still counts toward the 3 tags.
do $$
begin
  if not pg_temp.refused(pg_temp.tags('["4 stars", "2 stars"]'), 'one rating')
     or not pg_temp.refused(pg_temp.tags('["4 stars", "Must do", "Hidden gem", "Brunch"]'), 'at most 3 tags') then
    raise exception 'SR-2 failed';
  end if;
end $$;

-- SR-3. Free and a price together are still refused (one of Free, $, $$, $$$).
do $$
begin
  if not pg_temp.refused(pg_temp.tags('["Free", "$"]'), 'one price tag') then
    raise exception 'SR-3 failed';
  end if;
end $$;

-- SR-4. Letter case doesn't get around either rule: "4 stars" + "2 Stars", "FREE" + "$".
do $$
begin
  if not pg_temp.refused(pg_temp.tags('["4 stars", "2 Stars"]'), 'one rating')
     or not pg_temp.refused(pg_temp.tags('["4 STARS", "1 Star"]'), 'one rating')
     or not pg_temp.refused(pg_temp.tags('["FREE", "$"]'), 'one price tag') then
    raise exception 'SR-4 failed';
  end if;
end $$;

rollback;

-- Regression tests for 20270110000000_typed_links_dont_count.sql (owner, Dec 27): web addresses typed or pasted into a
-- pick's heading or subheading don't count towards its length, and count towards its 3 links instead; subheadings
-- can be up to 350 characters (500 until 20270112000000_subheading_350). Run only on a disposable test database that has it applied (never on live).
-- Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/typed_links_dont_count.test.sql

begin;

create function pg_temp.refused(p jsonb, msg text) returns boolean language plpgsql as $$
begin
  perform public.normalize_sections(p);
  return false;
exception when invalid_parameter_value then
  return sqlerrm like '%' || msg || '%';
end $$;
create function pg_temp.pick(o jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(jsonb_build_object('text', 'Pick', 'format', 'num') || o))) $$;

-- 1. The owner's case: a 150-character subheading plus a pasted address is accepted, and kept as typed.
do $$
declare
  sub text := repeat('k', 150) || ' https://densediscovery.com/issues/' || repeat('x', 300);
  n record;
begin
  select * into n from public.normalize_sections(pg_temp.pick(jsonb_build_object('note', sub)));
  if (n.sections -> 0 -> 'lines' -> 0 ->> 'note') <> sub then
    raise exception 'FAIL 1: the subheading with a pasted address was not kept as typed';
  end if;
end $$;

-- 2. 350 characters of words plus an address is accepted; 351 is refused with the new number.
do $$ begin
  if pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('s', 349) || ' www.example.com/a')), '')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('s', 351) || ' www.example.com')), 'item subheadings are limited to 350 characters') then
    raise exception 'FAIL 2: the 350-character subheading limit was not applied around a typed address';
  end if;
end $$;

-- 3. Headings: 80 characters of words plus an address is accepted; 81 is refused.
do $$ begin
  if pg_temp.refused(pg_temp.pick(jsonb_build_object('text', repeat('h', 79) || ' https://prrunclub.com')), '')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('text', repeat('h', 81) || ' https://prrunclub.com')), 'item headings are limited to 80 characters') then
    raise exception 'FAIL 3: the heading limit was not applied around a typed address';
  end if;
end $$;

-- 4. Typed addresses count towards the 3 links, with links made with Link: 3 in all is fine, 4 is refused.
do $$ begin
  if pg_temp.refused(pg_temp.pick(jsonb_build_object('text', 'Go https://a.com', 'note', 'see www.b.mx and https://c.co.uk/x.')), '')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('text', 'Go https://a.com', 'note', 'see www.b.mx, https://c.com and https://d.com')), 'an item can have at most 3 links')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'www.b.com www.c.com',
          'textLinks', jsonb_build_array(jsonb_build_object('in', 'note', 'at', 0, 'url', 'https://x.com'), jsonb_build_object('in', 'note', 'at', 0, 'url', 'https://y.com')))), 'an item can have at most 3 links') then
    raise exception 'FAIL 4: typed addresses did not count towards the 3 links';
  end if;
end $$;

-- 5. Only recognised addresses are left out: "www.goog", "https://localhost" and the like count as words, so long
--    text dressed up as an address can't get past the limit (review of PR 268).
do $$ begin
  if cardinality(private.typed_urls('www.goog https://localhost https://www.goog www.a.com')) <> 1
     or private.counted_length('ab www.goog cd') <> 14
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'www.' || repeat('x', 600))), 'item subheadings are limited to 350 characters')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'https://' || repeat('x', 600) || '!')), 'item subheadings are limited to 350 characters')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('text', 'https://localhost/' || repeat('x', 100))), 'item headings are limited to 80 characters') then
    raise exception 'FAIL 5: an unrecognised address was left out of the length';
  end if;
end $$;

-- 6. An address over 2,048 characters counts as words; one of exactly 2,048 is left out.
do $$
declare
  ok2048 text := 'https://a.com/' || repeat('p', 2048 - 14);
  long   text := 'https://a.com/' || repeat('p', 2049 - 14);
begin
  if char_length(ok2048) <> 2048 or private.counted_length(ok2048) <> 0 or private.counted_length(long) <> 2049
     or pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'words ' || ok2048)), '')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'words ' || long)), 'item subheadings are limited to 350 characters') then
    raise exception 'FAIL 6: the 2,048-character cap per address was not applied';
  end if;
end $$;

-- 7. A field's hard cap: 3 addresses of 2,048 plus the limit's words is the most there can be, and it's accepted.
do $$
declare a text := 'https://a.com/' || repeat('p', 2048 - 14);
begin
  if pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('s', 348) || a || ' ' || a || ' ' || a)), '') then
    raise exception 'FAIL 7: a subheading at the hard cap was refused';
  end if;
end $$;

-- 8. Past the hard cap a field is refused before any address is looked for (private.typed_urls isn't reached).
do $$
declare t0 timestamptz := clock_timestamp();
begin
  if not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('https://a.com/x ', 50000))), 'item subheadings are limited to 350 characters')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('text', repeat('www.a.com ', 50000))), 'item headings are limited to 80 characters')
     or clock_timestamp() - t0 > interval '2 seconds' then
    raise exception 'FAIL 8: a field past the hard cap was not refused quickly';
  end if;
end $$;

select 'all typed links checks passed' as result;
rollback;

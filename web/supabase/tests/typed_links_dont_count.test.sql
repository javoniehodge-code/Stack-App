-- Regression tests for 20270110000000_typed_links_dont_count.sql (owner, Dec 27): web addresses typed or pasted into a
-- pick's heading or subheading don't count towards its length, and count towards its 3 links instead; subheadings
-- can be up to 500 characters. Run only on a disposable test database that has it applied (never on live).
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

-- 2. 500 characters of words plus an address is accepted; 501 is refused with the new number.
do $$ begin
  if pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('s', 499) || ' www.example.com/a')), '')
     or not pg_temp.refused(pg_temp.pick(jsonb_build_object('note', repeat('s', 501) || ' www.example.com')), 'item subheadings are limited to 500 characters') then
    raise exception 'FAIL 2: the 500-character subheading limit was not applied around a typed address';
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

-- 5. An unfinished address ("www.goog", "https://localhost") isn't a link, and isn't counted in the length either.
do $$ begin
  if public.typed_url_count('www.goog https://localhost www.a.com') <> 1
     or char_length(public.without_typed_urls('ab www.goog cd')) <> 6
     or pg_temp.refused(pg_temp.pick(jsonb_build_object('note', 'www.goog www.goo www.go www.g')), '') then
    raise exception 'FAIL 5: unfinished addresses were counted as links';
  end if;
end $$;

select 'all typed links checks passed' as result;
rollback;

-- Regression tests for 20261218000000_text_links.sql (WL-1): a pick's links on words and in the text are kept apart from
-- the sentence (`textLinks`), checked and counted with its other links. Run only on a disposable test database that has it applied
-- (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/text_links.test.sql

begin;

create function pg_temp.norm(p jsonb) returns jsonb language sql as $$ select n.sections from public.normalize_sections(p) n $$;
create function pg_temp.refused(p jsonb, msg text) returns boolean language plpgsql as $$
begin
  perform public.normalize_sections(p);
  return false;
exception when invalid_parameter_value then
  return sqlerrm like '%' || msg || '%';
end $$;
create function pg_temp.one(ln jsonb) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(ln))) $$;
create function pg_temp.wl(field text, at int, words text, url text) returns jsonb language sql as $$
  select jsonb_build_object('in', field, 'at', at, 'words', words, 'url', url) $$;

-- 1. A pick's word links are kept (the heading's and the subheading's), with the plain heading and subheading.
do $$
declare got jsonb;
begin
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', 'Run Club Meetup', 'note', 'Registration – Monday 7:00 pm', 'format', 'num',
    'textLinks', jsonb_build_array(pg_temp.wl('note', 0, 'Registration', 'https://runclubnj.com/register'), pg_temp.wl('text', 0, 'Run Club', 'https://runclubnj.com')))));
  if got -> 0 -> 'lines' -> 0 -> 'textLinks' is distinct from '[{"in":"note","at":0,"words":"Registration","url":"https://runclubnj.com/register"},{"in":"text","at":0,"words":"Run Club","url":"https://runclubnj.com"}]'::jsonb
     or got -> 0 -> 'lines' -> 0 ->> 'note' is distinct from 'Registration – Monday 7:00 pm' then
    raise exception 'FAIL 1: word links were not kept: %', got;
  end if;
end $$;

-- 2. A link whose words aren't in its field any more is dropped (the rest of the pick is kept).
do $$
declare got jsonb;
begin
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', 'Hoboken Harriers', 'note', 'Saturday long runs', 'format', 'num',
    'textLinks', jsonb_build_array(pg_temp.wl('note', 0, 'Route map', 'https://strava.com/routes/1')))));
  if (got -> 0 -> 'lines' -> 0) ? 'textLinks' or got -> 0 -> 'lines' -> 0 ->> 'text' <> 'Hoboken Harriers' then
    raise exception 'FAIL 2: a link on missing words was kept: %', got;
  end if;
end $$;

-- 3. Up to 3 links in all: a name link and 2 word links are fine; a 4th (name link + 3 word links, or 2 links + 2) is
--    refused. A bad address, an empty or 81-character label and a field other than text or note are refused.
do $$ begin
  if pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A b c', 'format', 'num', 'links', '[{"url":"https://a.com"}]'::jsonb,
       'textLinks', jsonb_build_array(pg_temp.wl('text', 0, 'A', 'https://b.com'), pg_temp.wl('text', 2, 'b', 'https://c.com')))), '')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A b c', 'format', 'num', 'links', '[{"url":"https://a.com"}]'::jsonb,
       'textLinks', jsonb_build_array(pg_temp.wl('text', 0, 'A', 'https://b.com'), pg_temp.wl('text', 2, 'b', 'https://c.com'), pg_temp.wl('text', 4, 'c', 'https://d.com')))), 'at most 3 links')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A b', 'format', 'num', 'links', '[{"url":"https://a.com"},{"url":"https://e.com"}]'::jsonb,
       'textLinks', jsonb_build_array(pg_temp.wl('text', 0, 'A', 'https://b.com'), pg_temp.wl('text', 2, 'b', 'https://c.com')))), 'at most 3 links')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A', 'format', 'num', 'textLinks', jsonb_build_array(pg_temp.wl('text', 0, 'A', 'javascript:alert(1)')))), 'http(s) URLs')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A', 'format', 'num', 'textLinks', jsonb_build_array(pg_temp.wl('text', 0, '', 'https://a.com')))), '1 to 80 characters')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', repeat('w', 81), 'format', 'num', 'textLinks', jsonb_build_array(pg_temp.wl('text', 0, repeat('w', 81), 'https://a.com')))), '1 to 80 characters')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A', 'format', 'num', 'textLinks', jsonb_build_array(pg_temp.wl('title', 0, 'A', 'https://a.com')))), 'invalid text link') then
    raise exception 'FAIL 3: a word link limit was not applied as expected';
  end if;
end $$;

-- 5. A link in the text: kept at its place with its name (or none); placed past the field's end, it goes at the end; a
--    name over 40 characters is refused; it counts towards the 3 links.
do $$
declare got jsonb;
begin
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', 'PR Run Club', 'note', 'Join us next Monday', 'format', 'num',
    'textLinks', jsonb_build_array(
      jsonb_build_object('in', 'text', 'at', 11, 'url', 'https://prrunclub.com'),
      jsonb_build_object('in', 'note', 'at', 500, 'url', 'https://prrunclub.com/register', 'name', ' Registration ')))));
  if got -> 0 -> 'lines' -> 0 -> 'textLinks' is distinct from
       '[{"in":"text","at":11,"url":"https://prrunclub.com"},{"in":"note","at":19,"url":"https://prrunclub.com/register","name":"Registration"}]'::jsonb then
    raise exception 'FAIL 5: links in the text were not kept as expected: %', got;
  end if;
  if not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A', 'format', 'num',
       'textLinks', jsonb_build_array(jsonb_build_object('in', 'text', 'at', 1, 'url', 'https://a.com', 'name', repeat('n', 41))))), '40 characters')
     or not pg_temp.refused(pg_temp.one(jsonb_build_object('text', 'A', 'format', 'num', 'links', '[{"url":"https://a.com"},{"url":"https://e.com"}]'::jsonb,
       'textLinks', jsonb_build_array(jsonb_build_object('in', 'text', 'at', 1, 'url', 'https://b.com'), jsonb_build_object('in', 'note', 'at', 0, 'url', 'https://c.com')))), 'at most 3 links') then
    raise exception 'FAIL 5: a link in the text limit was not applied as expected';
  end if;
end $$;

-- 6. Positions count UTF-16 code units, as JavaScript does (an emoji counts 2): a link after "🎉 Go" stays at 5 (the
--    end), not 4 (between G and o). With several emoji, a position after "Party" stays, one inside 🥳 goes just after it,
--    one past the end goes to the end, and a link on words after emoji keeps its place.
do $$
declare got jsonb;
begin
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', '🎉 Go', 'note', '🎉🎉 Party 🥳 time', 'format', 'num',
    'textLinks', jsonb_build_array(
      jsonb_build_object('in', 'text', 'at', 5, 'url', 'https://a.com'),
      jsonb_build_object('in', 'note', 'at', 10, 'url', 'https://b.com')))));
  if got -> 0 -> 'lines' -> 0 -> 'textLinks' is distinct from
       '[{"in":"text","at":5,"url":"https://a.com"},{"in":"note","at":10,"url":"https://b.com"}]'::jsonb then
    raise exception 'FAIL 6: a link after emoji moved: %', got;
  end if;
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', 'Go 🎉', 'note', '🎉🎉 Party 🥳 time', 'format', 'num',
    'textLinks', jsonb_build_array(
      jsonb_build_object('in', 'note', 'at', 12, 'url', 'https://c.com'),
      jsonb_build_object('in', 'text', 'at', 99, 'url', 'https://d.com'),
      pg_temp.wl('note', 14, 'time', 'https://e.com')))));
  if got -> 0 -> 'lines' -> 0 -> 'textLinks' is distinct from
       '[{"in":"note","at":13,"url":"https://c.com"},{"in":"text","at":5,"url":"https://d.com"},{"in":"note","at":14,"words":"time","url":"https://e.com"}]'::jsonb then
    raise exception 'FAIL 6: positions around emoji were not kept on character boundaries: %', got;
  end if;
  if public.utf16_place('🎉 Go', 1) <> 2 or public.utf16_place('🎉 Go', 99) <> 5 or public.utf16_place('', 3) <> 0 then
    raise exception 'FAIL 6: utf16_place';
  end if;
end $$;

-- 4. A pick without text links is as before (no textLinks key).
do $$
declare got jsonb;
begin
  got := pg_temp.norm(pg_temp.one(jsonb_build_object('text', 'Plain', 'format', 'num')));
  if (got -> 0 -> 'lines' -> 0) ? 'textLinks' then
    raise exception 'FAIL 4: a pick without text links got some: %', got;
  end if;
end $$;

select 'all text links checks passed' as result;
rollback;

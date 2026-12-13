-- Links in a pick's text (owner, Dec 13; docs/party-mode-build-plan.md › 10d). Two kinds, kept apart from the sentence
-- in `textLinks` (the heading and subheading stay plain text):
--   a link on words:      { in: "text" | "note", at, words, url }  (the field, where the words start, the words, the address)
--   a link in the text:   { in: "text" | "note", at, url, name? }   (shown at `at` on its name or domain)
--
-- public.normalize_sections is replaced by the same function as in 20261217000000_pick_limits.sql (the latest), which
-- also keeps `textLinks`: an address must be http(s), at most 2048 characters; linked words 1 to 80 characters (a link
-- whose words aren't in its field any more is dropped); a name at most 40 characters; a link in the text placed no
-- further than its field's end. A pick has at most 3 links in all (its links and its text links): "an item can have at
-- most 3 links". Nothing already saved is rewritten (no stack has text links yet).
--
-- Positions (`at`) count UTF-16 code units, as JavaScript strings and the editor's selection do: an emoji or another
-- character outside the Basic Multilingual Plane counts 2. public.utf16_place puts a position on a character boundary
-- in that count (inside such a character: just after it; past the end: the end), so "🎉 Go" (5 units) keeps a link at 5.
-- Rollback: web/supabase/rollbacks/20261218000000_text_links.down.sql.

begin;

-- A position in `t` counted in UTF-16 code units (as JavaScript does), moved onto a character boundary: the first
-- boundary at or after `at`, or the end of `t`. Under 0 is 0.
create or replace function public.utf16_place(t text, at int) returns int
language sql
immutable
set search_path = ''
as $$
  select case when at <= 0 then 0 else coalesce(
    (select min(b) from (
       select sum(case when ascii(substr(t, i, 1)) > 65535 then 2 else 1 end) over (order by i) as b
       from generate_series(1, char_length(t)) as i
     ) x where b >= at),
    (select coalesce(sum(case when ascii(substr(t, i, 1)) > 65535 then 2 else 1 end), 0)::int from generate_series(1, char_length(t)) as i))::int end
$$;

create or replace function public.normalize_sections(p jsonb, out sections jsonb, out line_count int)
language plpgsql
volatile
set search_path = ''
as $fn$
declare
  sec    jsonb;
  ln     jsonb;
  lbl    text;
  txt    text;
  nte    text;
  lnk    text;
  fmt    text;
  nm     text;
  lks    jsonb;
  lx     jsonb;
  lu     text;
  pid    text;
  tg     text;
  tags   jsonb;
  seen   text[] := '{}';
  prices int;
  titled int := 0;
  obj    jsonb;
  lines  jsonb;
  wls    jsonb;
  wx     jsonb;
  wf     text;
  ww     text;
  wu     text;
  wt     text;
  wa     int;
begin
  sections := '[]'::jsonb;
  line_count := 0;
  if p is null or jsonb_typeof(p) <> 'array' then
    raise exception 'sections must be an array' using errcode = '22023';
  end if;
  for sec in select * from jsonb_array_elements(p) loop
    lbl := nullif(public.one_line(sec ->> 'label'), '');
    if char_length(lbl) > 40 then
      raise exception 'section titles are limited to 40 characters' using errcode = '22023';
    end if;
    lines := '[]'::jsonb;
    for ln in select * from jsonb_array_elements(coalesce(sec -> 'lines', '[]'::jsonb)) loop
      fmt := nullif(ln ->> 'format', '');
      if fmt in ('text', 'bold') then
        raise exception 'paragraphs and bold lines aren''t items: make them numbered or bulleted' using errcode = '22023';
      end if;
      if fmt is not null and fmt not in ('num', 'bullet') then
        raise exception 'invalid line format' using errcode = '22023';
      end if;
      txt := public.one_line(ln ->> 'text');
      nte := nullif(public.one_line(ln ->> 'note'), '');
      -- Links: from `links`, or from an older line's single `link`. Blank and repeated ones are dropped.
      lks := '[]'::jsonb;
      for lx in select * from jsonb_array_elements(
        case when jsonb_typeof(ln -> 'links') = 'array' then ln -> 'links'
             when nullif(btrim(coalesce(ln ->> 'link', '')), '') is not null
               then jsonb_build_array(jsonb_build_object('url', ln ->> 'link', 'name', ln ->> 'linkName'))
             else '[]'::jsonb end) loop
        lu := nullif(btrim(coalesce(case when jsonb_typeof(lx) = 'object' then lx ->> 'url' end, '')), '');
        continue when lu is null or exists (select 1 from jsonb_array_elements(lks) y where y ->> 'url' = lu);
        if lu !~* '^https?://[^\s]+$' or char_length(lu) > 2048 then
          raise exception 'links must be http(s) URLs' using errcode = '22023';
        end if;
        nm := nullif(public.one_line(lx ->> 'name'), '');
        if char_length(nm) > 40 then
          raise exception 'link names are limited to 40 characters' using errcode = '22023';
        end if;
        lks := lks || jsonb_build_array(jsonb_build_object('url', lu) || case when nm is null then '{}'::jsonb else jsonb_build_object('name', nm) end);
      end loop;
      lnk := lks -> 0 ->> 'url';
      tags := '[]'::jsonb;
      prices := 0;
      if jsonb_typeof(ln -> 'tags') = 'array' then
        for tg in select public.one_line(x) from jsonb_array_elements_text(ln -> 'tags') x loop
          continue when tg = '' or exists (select 1 from jsonb_array_elements_text(tags) y where lower(y) = lower(tg));
          if char_length(tg) > 20 then
            raise exception 'tags are limited to 20 characters' using errcode = '22023';
          end if;
          if tg in ('Free', '$', '$$', '$$$') then
            prices := prices + 1;
          end if;
          tags := tags || to_jsonb(tg);
        end loop;
      end if;
      -- Links in the text (20261218000000_text_links), kept apart from the sentence: on words { in, at, words, url }, or
      -- in the text { in, at, url, name? }. A link on words that aren't in its field any more is dropped (the field was
      -- edited); a link in the text past its field's end goes at the end; a bad address is refused.
      wls := '[]'::jsonb;
      if jsonb_typeof(ln -> 'textLinks') = 'array' then
        for wx in select * from jsonb_array_elements(ln -> 'textLinks') loop
          continue when jsonb_typeof(wx) <> 'object';
          wf := wx ->> 'in';
          if wf is null or wf not in ('text', 'note') then
            raise exception 'invalid text link' using errcode = '22023';
          end if;
          wu := nullif(btrim(coalesce(wx ->> 'url', '')), '');
          if wu is null or wu !~* '^https?://[^\s]+$' or char_length(wu) > 2048 then
            raise exception 'links must be http(s) URLs' using errcode = '22023';
          end if;
          wt := case when wf = 'text' then txt else coalesce(nte, '') end;
          -- Positions in UTF-16 code units, on a character boundary within the field (see public.utf16_place).
          wa := public.utf16_place(wt, case when (wx ->> 'at') ~ '^[0-9]{1,6}$' then (wx ->> 'at')::int else 0 end);
          if wx ? 'words' then
            ww := public.one_line(wx ->> 'words');
            if ww = '' or char_length(ww) > 80 then
              raise exception 'linked words must be 1 to 80 characters' using errcode = '22023';
            end if;
            continue when position(ww in wt) = 0;
            wls := wls || jsonb_build_array(jsonb_build_object('in', wf, 'at', wa, 'words', ww, 'url', wu));
          else
            ww := nullif(public.one_line(wx ->> 'name'), '');
            if char_length(ww) > 40 then
              raise exception 'link names are limited to 40 characters' using errcode = '22023';
            end if;
            wls := wls || jsonb_build_array(jsonb_build_object('in', wf, 'at', wa, 'url', wu)
              || case when ww is null then '{}'::jsonb else jsonb_build_object('name', ww) end);
          end if;
        end loop;
      end if;
      -- A pick with nothing in it is dropped; one with anything in it needs a heading.
      continue when txt = '' and nte is null and lnk is null and jsonb_array_length(tags) = 0;
      if txt = '' then
        raise exception 'every item needs a heading' using errcode = '22023';
      end if;
      if char_length(txt) > 80 then
        raise exception 'item headings are limited to 80 characters' using errcode = '22023';
      end if;
      if char_length(nte) > 150 then
        raise exception 'item subheadings are limited to 150 characters' using errcode = '22023';
      end if;
      if jsonb_array_length(tags) > 3 then
        raise exception 'an item can have at most 3 tags' using errcode = '22023';
      end if;
      if prices > 1 then
        raise exception 'an item can have one price tag' using errcode = '22023';
      end if;
      if jsonb_array_length(lks) + jsonb_array_length(wls) > 3 then
        raise exception 'an item can have at most 3 links' using errcode = '22023';
      end if;
      if jsonb_array_length(lks) > 2 then
        raise exception 'an item can have at most 2 links' using errcode = '22023';
      end if;
      nm := lks -> 0 ->> 'name';
      pid := lower(ln ->> 'id');
      if pid is null or pid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or pid = any (seen) then
        pid := gen_random_uuid()::text;
      end if;
      seen := seen || pid;
      obj := jsonb_build_object('id', pid, 'text', txt, 'link', lnk);
      if nte is not null then obj := obj || jsonb_build_object('note', nte); end if;
      if fmt is not null then obj := obj || jsonb_build_object('format', fmt); end if;
      if nm is not null then obj := obj || jsonb_build_object('linkName', nm); end if;
      if jsonb_array_length(lks) > 0 then obj := obj || jsonb_build_object('links', lks); end if;
      if jsonb_array_length(tags) > 0 then obj := obj || jsonb_build_object('tags', tags); end if;
      if jsonb_array_length(wls) > 0 then obj := obj || jsonb_build_object('textLinks', wls); end if;
      lines := lines || jsonb_build_array(obj);
      line_count := line_count + 1;
    end loop;
    continue when jsonb_array_length(lines) = 0;
    if lbl is not null then
      titled := titled + 1;
    end if;
    sections := sections || jsonb_build_array(jsonb_build_object('label', lbl, 'lines', lines));
  end loop;
  if titled > 5 then
    raise exception 'a stack can have at most 5 sections' using errcode = '22023';
  end if;
  if line_count > 20 then
    raise exception 'a stack can have at most 20 items' using errcode = '22023';
  end if;
end;
$fn$;

commit;

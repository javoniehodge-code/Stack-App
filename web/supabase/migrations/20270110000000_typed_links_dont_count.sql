-- Web addresses typed or pasted into a pick's heading or subheading don't count towards its length (owner, Dec 27),
-- just as a link made with Link doesn't; they count towards the 3 links per pick instead. A pick's subheading can be
-- up to 500 characters (was 150). The heading stays at 80.
--
-- Only a recognised address of up to 2,048 characters is left out, by the same rule as the editor (TYPED_LINK and
-- typedUrls in web/src/lib/linkEdits.ts), so the two always agree. A field also has a hard cap in all: its limit plus
-- 3 addresses of 2,048 characters.
--
-- Rollback: supabase/rollbacks/20270110000000_typed_links_dont_count.down.sql.

-- The web addresses typed into a field that count as links: each https://, http:// or www. run (a run ends at a
-- space), without sentence punctuation after it or a closing bracket opened before it (urlEnd in linkEdits.ts),
-- kept when it's a recognised address (TYPED_LINK) of up to 2,048 characters.
create or replace function private.typed_urls(t text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $fn$
declare
  m   text;
  c   text;
  op  text;
  out text[] := '{}';
begin
  -- Never more than a field's hard cap (normalize_sections checks it first): a subheading's 500 + 3 × 2,048.
  if char_length(coalesce(t, '')) > 500 + 3 * 2048 then
    raise exception 'text too long to look for web addresses' using errcode = '22023';
  end if;
  for m in select r[1] from regexp_matches(coalesce(t, ''), '((?:https?://|www\.)\S+)', 'gi') as x(r) loop
    loop
      exit when m = '';
      c := right(m, 1);
      if position(c in '.,;:!?''"') > 0 then
        m := left(m, -1);
      elsif c in (')', ']') then
        op := case c when ')' then '(' else '[' end;
        exit when char_length(m) - char_length(replace(m, op, '')) >= char_length(m) - char_length(replace(m, c, ''));
        m := left(m, -1);
      else
        exit;
      end if;
    end loop;
    if char_length(m) <= 2048
       and m ~* '^(?:https?://(?:www\.)?|www\.)(?!www\.)(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)(?::[0-9]{1,5})?(?:[/?#]\S*)?$' then
      out := out || m;
    end if;
  end loop;
  return out;
end;
$fn$;
-- Only normalize_sections uses it (as the security definer publish functions' owner): nobody can call it directly.
revoke execute on function private.typed_urls(text) from public, anon, authenticated;

-- A field's length as its limit counts it: its recognised typed addresses left out.
create or replace function private.counted_length(t text)
returns int
language sql
immutable
set search_path = ''
as $fn$
  select char_length(coalesce(t, '')) - coalesce((select sum(char_length(u)) from unnest(private.typed_urls(t)) u), 0)::int
$fn$;
revoke execute on function private.counted_length(text) from public, anon, authenticated;

-- normalize_sections: as in 20261220000000_stack_mentions.sql, with recognised typed web addresses left out of the
-- heading's and subheading's length and counted towards the 3 links, a hard cap on each field, and subheadings up
-- to 500 characters.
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
  wd     jsonb;
  wdate  text;
  wst    text;
  wen    text;
  mns    jsonb;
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
      -- The hard cap first, before any address is looked for: a field's limit plus 3 addresses of 2,048.
      if char_length(txt) > 80 + 3 * 2048 then
        raise exception 'item headings are limited to 80 characters' using errcode = '22023';
      end if;
      if char_length(nte) > 500 + 3 * 2048 then
        raise exception 'item subheadings are limited to 500 characters' using errcode = '22023';
      end if;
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
      -- When it happens (20261219000000_pick_dates): { date, start?, end? }. A bad date drops it all; a bad time, or an
      -- end without a start, is dropped.
      wd := null;
      if jsonb_typeof(ln -> 'when') = 'object' then
        wdate := ln -> 'when' ->> 'date';
        begin
          if wdate !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or to_char(wdate::date, 'YYYY-MM-DD') <> wdate then
            wdate := null;
          end if;
        exception when others then
          wdate := null;
        end;
        if wdate is not null then
          wst := ln -> 'when' ->> 'start';
          wen := ln -> 'when' ->> 'end';
          if wst !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then wst := null; end if;
          if wst is null or wen !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then wen := null; end if;
          wd := jsonb_build_object('date', wdate)
            || case when wst is null then '{}'::jsonb else jsonb_build_object('start', wst) end
            || case when wen is null then '{}'::jsonb else jsonb_build_object('end', wen) end;
        end if;
      end if;
      -- @mentions (20261220000000_stack_mentions): kept only where their @username is still in their field.
      mns := public.clean_mentions(txt, ln -> 'mentions', 'text') || public.clean_mentions(coalesce(nte, ''), ln -> 'mentions', 'note');
      -- A pick with nothing in it is dropped; one with anything in it needs a heading.
      continue when txt = '' and nte is null and lnk is null and jsonb_array_length(tags) = 0;
      if txt = '' then
        raise exception 'every item needs a heading' using errcode = '22023';
      end if;
      if private.counted_length(txt) > 80 then
        raise exception 'item headings are limited to 80 characters' using errcode = '22023';
      end if;
      if private.counted_length(nte) > 500 then
        raise exception 'item subheadings are limited to 500 characters' using errcode = '22023';
      end if;
      if jsonb_array_length(tags) > 3 then
        raise exception 'an item can have at most 3 tags' using errcode = '22023';
      end if;
      if prices > 1 then
        raise exception 'an item can have one price tag' using errcode = '22023';
      end if;
      if jsonb_array_length(lks) + jsonb_array_length(wls) + coalesce(cardinality(private.typed_urls(txt)), 0) + coalesce(cardinality(private.typed_urls(nte)), 0) > 3 then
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
      if wd is not null then obj := obj || jsonb_build_object('when', wd); end if;
      if jsonb_array_length(mns) > 0 then obj := obj || jsonb_build_object('mentions', mns); end if;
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

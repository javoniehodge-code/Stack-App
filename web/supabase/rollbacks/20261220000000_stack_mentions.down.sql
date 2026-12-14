-- Rollback for 20261220000000_stack_mentions.sql: mentions go (the column, the notices, the 'stack_mention'
-- notifications, the triggers and functions), and normalize_sections, publish_draft, publish_stack_edit and
-- stacks_edited_at go back to their earlier definitions (20261219000000_pick_dates, 20261201000000_publish_checks,
-- 20261207000000_edit_conflict_code, 20261206000000_publish_stack_edits). Picks' `mentions` are dropped when a Stack is
-- next written. Re-runnable.

begin;

drop trigger if exists stacks_notify_mentions on public.stacks;
drop trigger if exists stacks_clean_mentions on public.stacks;
drop function if exists private.notify_stack_mentions();
drop function if exists private.stacks_clean_mentions();
drop function if exists private.unblocked_mentions(uuid, jsonb);
drop table if exists private.stack_mention_notices;
delete from public.notifications where type = 'stack_mention';
drop index if exists public.notifications_stack_mention_uniq;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost'));

create or replace function public.stacks_edited_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.title, new.description, new.sections, new.theme_emoji, new.theme_color, new.is_place, new.location, new.categories, new.visibility)
     is distinct from
     (old.title, old.description, old.sections, old.theme_emoji, old.theme_color, old.is_place, old.location, old.categories, old.visibility) then
    new.edited_at := clock_timestamp();
  end if;
  return new;
end;
$$;

drop function if exists public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb);
create or replace function public.publish_draft(
  p_id          uuid,
  p_title       text,
  p_sections    jsonb,
  p_tags        text[],
  p_style       text default 'numbered',
  p_description text default null,
  p_visibility  text default null,
  p_location    text default null,
  p_theme_emoji text default null,
  p_theme_color text default null,
  p_is_place    boolean default null,
  p_categories  text[] default null,
  p_attempt     uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid    uuid := auth.uid();
  d      drafts;
  descr  text := public.one_line(p_description);
  loc    text := btrim(coalesce(p_location, ''));
  forked uuid;
  t      text;
  cats   text[] := coalesce(p_categories, '{}');
  -- Left out (an older app version, which has no place question): a Stack with a city is about a place, so its
  -- city is kept. An explicit No from the new app clears the city below.
  place  boolean := coalesce(p_is_place, btrim(coalesce(p_location, '')) <> '');
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  -- One at a time per draft, with publish_status too: a check waits for this publish to finish.
  perform pg_advisory_xact_lock(hashtextextended('publish:' || p_id::text, 0));
  select * into d from drafts where id = p_id and owner_id = uid for update;
  -- Published already (this is a retry, whose save may have brought the draft back): the same answer, the draft
  -- removed, and nothing new.
  if exists (select 1 from stacks s where s.id = p_id and s.author_id = uid and s.status = 'published') then
    delete from drafts where id = p_id and owner_id = uid;
    return p_id;
  end if;
  if d.id is null then
    raise exception 'draft not found' using errcode = 'P0002';
  end if;
  -- A check already said this attempt didn't publish (its answer came first), so the draft went back to editing.
  if p_attempt is not null and exists (select 1 from publish_attempts a where a.id = p_attempt) then
    raise exception 'this publish was stopped: publish again' using errcode = '55000';
  end if;
  if d.edit_of is not null then
    raise exception 'edits to a published stack are saved, not published' using errcode = '22023';
  end if;
  if p_visibility is not null and p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'invalid visibility' using errcode = '22023';
  end if;
  if char_length(descr) > 160 then
    raise exception 'descriptions are limited to 160 characters' using errcode = '22023';
  end if;
  if p_theme_emoji is not null and not (p_theme_emoji = any (public.theme_emojis())) then
    raise exception 'pick one of the theme emoji' using errcode = '22023';
  end if;
  if p_theme_color is not null and not (p_theme_color = any (public.theme_colors())) then
    raise exception 'pick one of the theme colours' using errcode = '22023';
  end if;
  if not (cats <@ public.stack_categories_list()) then
    raise exception 'pick categories from the list' using errcode = '22023';
  end if;
  if cardinality(cats) > 2 or cardinality(cats) <> cardinality(array(select distinct unnest(cats))) then
    raise exception 'a stack can have up to 2 different categories' using errcode = '22023';
  end if;
  -- The publish checks (title, category, city, items, sections), shared with save_stack.
  perform public.check_publishable(p_title, p_sections, cats, place, loc);
  -- Not about a place: no city.
  if not place then
    loc := '';
  end if;
  forked := d.remixed_from;
  if forked is not null and not exists (
    select 1 from stacks s where s.id = forked and s.status = 'published' and can_open_stack(s)
  ) then
    forked := null;
  end if;

  insert into stacks (id, author_id, title, description, sections, status, forked_from_id, style, visibility, location,
                      theme_emoji, theme_color, is_place, categories)
  values (p_id, uid, btrim(p_title), descr, coalesce(p_sections, '[]'::jsonb), 'published', forked,
          coalesce(p_style, 'numbered'), coalesce(p_visibility, 'public'), loc,
          p_theme_emoji, p_theme_color, place, cats);

  if p_tags is not null then
    if array_length(p_tags, 1) > 20 then
      raise exception 'a stack can have at most 20 tags' using errcode = '22023';
    end if;
    foreach t in array p_tags loop
      t := btrim(regexp_replace(t, '^#', ''));
      continue when t = '';
      insert into stack_tags (stack_id, tag) values (p_id, left(t, 40)) on conflict do nothing;
    end loop;
  end if;

  delete from drafts where id = p_id and owner_id = uid;
  return p_id;
end;
$$;
revoke execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid) from public, anon;
grant execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid) to authenticated;

drop function if exists public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb);
create or replace function public.publish_stack_edit(
  p_id           uuid,
  p_base_version timestamptz,
  p_title        text,
  p_description  text,
  p_sections     jsonb,
  p_visibility   text,
  p_theme_emoji  text,
  p_theme_color  text,
  p_is_place     boolean,
  p_location     text,
  p_categories   text[],
  p_attempt      uuid default null,
  p_force        boolean default false
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  st      stacks;
  descr   text := public.one_line(p_description);
  place   boolean := coalesce(p_is_place, false);
  loc     text := btrim(coalesce(p_location, ''));
  cats    text[] := coalesce(p_categories, '{}');
  changed boolean;
  version timestamptz;
  seen    text;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into st from stacks where id = p_id and author_id = uid and status = 'published' for update;
  if not found then
    raise exception 'stack not found' using errcode = 'P0002';
  end if;
  -- This attempt already went through (its reply was lost, or it's a replay): nothing more to write, even if the
  -- Stack changed since. A stopped one is refused.
  select a.outcome into seen from edit_attempts a where a.stack_id = p_id and a.attempt = p_attempt;
  if seen = 'applied' then
    return st.edited_at;
  end if;
  if seen = 'stopped' then
    raise exception 'this save was stopped: publish again' using errcode = '55000';
  end if;
  if not coalesce(p_force, false) and (p_base_version is null or st.edited_at is distinct from p_base_version) then
    raise exception 'this stack changed on another device' using errcode = 'PT409';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'invalid visibility' using errcode = '22023';
  end if;
  if char_length(descr) > 160 then
    raise exception 'descriptions are limited to 160 characters' using errcode = '22023';
  end if;
  if p_theme_emoji is null or not (p_theme_emoji = any (public.theme_emojis())) then
    raise exception 'pick one of the theme emoji' using errcode = '22023';
  end if;
  if p_theme_color is null or not (p_theme_color = any (public.theme_colors())) then
    raise exception 'pick one of the theme colours' using errcode = '22023';
  end if;
  if not (cats <@ public.stack_categories_list()) then
    raise exception 'pick categories from the list' using errcode = '22023';
  end if;
  if cardinality(cats) > 2 or cardinality(cats) <> cardinality(array(select distinct unnest(cats))) then
    raise exception 'a stack can have up to 2 different categories' using errcode = '22023';
  end if;
  -- The same checks as publishing (title, items, sections, the city's limit).
  perform public.check_publishable(p_title, p_sections, cats, place, loc);
  if not place then
    loc := '';
  end if;

  changed := not (public.one_line(p_title) = st.title and descr = coalesce(st.description, '')
                  and (select n.sections from public.normalize_sections(coalesce(p_sections, '[]'::jsonb)) n) = st.sections);
  -- The content, only when it changed (writing it moves the "Updated" date).
  if changed then
    update stacks
       set title = btrim(p_title),
           description = descr,
           sections = coalesce(p_sections, '[]'::jsonb)
     where id = p_id;
  end if;
  -- The Finalize choices and privacy, and this attempt.
  update stacks
     set theme_emoji = p_theme_emoji,
         theme_color = p_theme_color,
         is_place = place,
         location = loc,
         categories = cats,
         visibility = p_visibility
   where id = p_id
  returning edited_at into version;
  if p_attempt is not null then
    insert into edit_attempts (stack_id, attempt, outcome) values (p_id, p_attempt, 'applied');
    delete from edit_attempts where stack_id = p_id and at < now() - interval '30 days';
  end if;

  delete from drafts where edit_of = p_id and owner_id = uid;
  delete from stacks where edit_of = p_id and author_id = uid;
  return version;
end;
$$;
revoke execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean) from public, anon;
grant execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean) to authenticated;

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
      if wd is not null then obj := obj || jsonb_build_object('when', wd); end if;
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

drop function if exists public.clean_mentions(text, jsonb, text);
drop function if exists private.mention_account_ok(uuid, text);
alter table public.stacks drop column if exists description_mentions;

commit;

notify pgrst, 'reload schema';

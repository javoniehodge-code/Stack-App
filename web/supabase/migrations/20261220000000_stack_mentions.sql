-- @mentions in Stacks (owner, Dec 13): a Stack's description and its picks' headings and subheadings can mention
-- creators, picked from suggestions while typing @. The text stays plain; each mention is kept apart from it:
--   { in: "description" | "text" | "note", at, id, handle }
-- `at` is where its "@" is, in UTF-16 code units (as the editor and textLinks count, see public.utf16_place); `id` is
-- the account (stable through username changes); `handle` is the username as it was written. Picks keep theirs in
-- `sections` (line.mentions), the description in the new column stacks.description_mentions.
--
-- * public.clean_mentions(): a mention is kept only while "@{handle}" is still at its place, whole (not inside an
--   email or a longer @word), and the account exists and has (or had) that username. Typing "@name" never makes one:
--   only choosing a suggestion does. Up to 10 per field.
-- * normalize_sections (as in 20261219000000_pick_dates, the latest) keeps `mentions`; a BEFORE trigger cleans the
--   description's and drops any between people blocked with the author.
-- * publish_draft and publish_stack_edit take p_description_mentions (left out by an older app version: none for a new
--   Stack; an edit keeps the ones still in its description; the app always sends them, [] for none). The old
--   signatures go, so older calls reach these. publish_stack_edit writes privacy and content in one update.
-- * Notifications ('stack_mention'): when a published Stack is written while public, each account mentioned in it
--   that hasn't been told about this Stack yet gets one, once per Stack per person ever (private.stack_mention_notices),
--   so republishing, edits that keep a mention, and removing then re-adding one notify nobody again. Drafts aren't in
--   this table, so drafting and autosave never notify. Unlisted and private Stacks notify nobody (made public later:
--   notified then). Not yourself, not anyone blocked with you either way, at most 20 people per write.
-- * Shown under the account's current username: the app looks the ids up in profiles (row-level security hides anyone
--   blocked with the viewer; a deleted account is gone, so its mention shows as the plain text written).
-- Rollback: web/supabase/rollbacks/20261220000000_stack_mentions.down.sql.

begin;

alter table public.stacks add column if not exists description_mentions jsonb not null default '[]'::jsonb;

-- Whether an account exists and has, or had, this username (security definer: past_handles is closed to clients).
create or replace function private.mention_account_ok(p_id uuid, p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_id and p.handle = p_handle)
      or exists (select 1 from public.past_handles h join public.profiles p on p.id = h.user_id
                  where h.handle = p_handle and h.user_id = p_id);
$$;
revoke execute on function private.mention_account_ok(uuid, text) from public, anon, authenticated;

-- A field's mentions (`fld`) from `arr`, as kept: each one's "@handle" still whole at its place, its account real,
-- once per place, in order, up to 10. Anything else in `arr` is ignored.
create or replace function public.clean_mentions(t text, arr jsonb, fld text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  mx  jsonb;
  out jsonb := '[]'::jsonb;
  h   text;
  mid text;
  at  int;
  ci  int;
  nxt text;
begin
  if t is null or jsonb_typeof(arr) is distinct from 'array' then
    return out;
  end if;
  for mx in select x from jsonb_array_elements(arr) x where jsonb_typeof(x) = 'object' and x ->> 'in' = fld
            order by case when (x ->> 'at') ~ '^[0-9]{1,6}$' then (x ->> 'at')::int end loop
    exit when jsonb_array_length(out) >= 10;
    h := lower(mx ->> 'handle');
    mid := lower(mx ->> 'id');
    continue when h is null or h !~ '^[a-z0-9._]{3,30}$' or mid is null
      or mid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (mx ->> 'at') !~ '^[0-9]{1,6}$';
    at := (mx ->> 'at')::int;
    -- The character at UTF-16 position `at` (none: not on a character boundary, or past the end).
    select i into ci from generate_series(0, char_length(t)) i
     where i + (select count(*) from generate_series(1, i) j where ascii(substr(t, j, 1)) > 65535) = at;
    continue when ci is null;
    continue when lower(substr(t, ci + 1, char_length(h) + 1)) <> '@' || h;
    -- Whole: not after a letter, digit, dot or underscore (an email), not followed by more of a username.
    continue when ci > 0 and substr(t, ci, 1) ~ '[A-Za-z0-9._]';
    nxt := substr(t, ci + char_length(h) + 2, 2);
    continue when nxt ~ '^([A-Za-z0-9]|[._][A-Za-z0-9])';
    continue when exists (select 1 from jsonb_array_elements(out) y where (y ->> 'at')::int = at);
    continue when not private.mention_account_ok(mid::uuid, h);
    out := out || jsonb_build_array(jsonb_build_object('in', fld, 'at', at, 'id', mid, 'handle', h));
  end loop;
  return out;
end;
$fn$;
grant execute on function public.clean_mentions(text, jsonb, text) to anon, authenticated;

-- normalize_sections: as in 20261219000000_pick_dates.sql, keeping `mentions`.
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

-- publish_draft: as in 20261201000000_publish_checks.sql, with p_description_mentions.
drop function if exists public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid);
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
  p_attempt     uuid default null,
  p_description_mentions jsonb default null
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
                      theme_emoji, theme_color, is_place, categories, description_mentions)
  values (p_id, uid, btrim(p_title), descr, coalesce(p_sections, '[]'::jsonb), 'published', forked,
          coalesce(p_style, 'numbered'), coalesce(p_visibility, 'public'), loc,
          p_theme_emoji, p_theme_color, place, cats, coalesce(p_description_mentions, '[]'::jsonb));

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
revoke execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb) from public, anon;
grant execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb) to authenticated;

-- publish_stack_edit: as in 20261207000000_edit_conflict_code.sql, with p_description_mentions.
drop function if exists public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean);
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
  p_force        boolean default false,
  p_description_mentions jsonb default null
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
  dm      jsonb;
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

  -- Left out (an older app version): the description's mentions stay, where their @usernames still are.
  dm := public.clean_mentions(descr, coalesce(p_description_mentions, st.description_mentions), 'description');
  changed := not (public.one_line(p_title) = st.title and descr = coalesce(st.description, '')
                  and (select n.sections from public.normalize_sections(coalesce(p_sections, '[]'::jsonb)) n) = st.sections
                  and dm = coalesce(st.description_mentions, '[]'::jsonb));
  -- The Finalize choices and privacy, with the content when it changed, in one write (20261220000000_stack_mentions),
  -- so the mention notifications see only the Stack as it ends up. The content's columns are written only when it
  -- changed: writing them moves the "Updated" date (stacks_before_write runs on an update of them).
  if changed then
    update stacks
       set theme_emoji = p_theme_emoji,
           theme_color = p_theme_color,
           is_place = place,
           location = loc,
           categories = cats,
           visibility = p_visibility,
           title = btrim(p_title),
           description = descr,
           description_mentions = dm,
           sections = coalesce(p_sections, '[]'::jsonb)
     where id = p_id
    returning edited_at into version;
  else
    update stacks
       set theme_emoji = p_theme_emoji,
           theme_color = p_theme_color,
           is_place = place,
           location = loc,
           categories = cats,
           visibility = p_visibility
     where id = p_id
    returning edited_at into version;
  end if;
  -- This attempt.
  if p_attempt is not null then
    insert into edit_attempts (stack_id, attempt, outcome) values (p_id, p_attempt, 'applied');
    delete from edit_attempts where stack_id = p_id and at < now() - interval '30 days';
  end if;

  delete from drafts where edit_of = p_id and owner_id = uid;
  delete from stacks where edit_of = p_id and author_id = uid;
  return version;
end;
$$;
revoke execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb) from public, anon;
grant execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb) to authenticated;

-- A Stack's mentions without anyone blocked with its author (either way).
create or replace function private.unblocked_mentions(p_author uuid, arr jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(arr, '[]'::jsonb)) with ordinality as x(m, o)
   where not public.blocked_between(p_author, (m ->> 'id')::uuid);
$$;
revoke execute on function private.unblocked_mentions(uuid, jsonb) from public, anon, authenticated;

-- Before a Stack is written (after stacks_before_write has tidied its text): its description's mentions cleaned, and
-- no mention of anyone blocked with its author.
create or replace function private.stacks_clean_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.description_mentions := private.unblocked_mentions(new.author_id,
    public.clean_mentions(coalesce(new.description, ''), new.description_mentions, 'description'));
  if jsonb_typeof(new.sections) = 'array' and jsonb_path_exists(new.sections, '$[*].lines[*].mentions[*]') then
    new.sections := (
      select coalesce(jsonb_agg(
               sec || jsonb_build_object('lines', (
                 select coalesce(jsonb_agg(
                          case when ln ? 'mentions' then
                            case when jsonb_array_length(private.unblocked_mentions(new.author_id, ln -> 'mentions')) > 0
                                 then ln || jsonb_build_object('mentions', private.unblocked_mentions(new.author_id, ln -> 'mentions'))
                                 else ln - 'mentions' end
                          else ln end order by lo), '[]'::jsonb)
                   from jsonb_array_elements(sec -> 'lines') with ordinality as l(ln, lo)))
               order by so), '[]'::jsonb)
        from jsonb_array_elements(new.sections) with ordinality as s(sec, so));
  end if;
  return new;
end;
$$;
revoke execute on function private.stacks_clean_mentions() from public, anon, authenticated;

drop trigger if exists stacks_clean_mentions on public.stacks;
create trigger stacks_clean_mentions
  before insert or update of description, description_mentions, sections, author_id on public.stacks
  for each row execute function private.stacks_clean_mentions();

-- The description's mentions count as content for the edit version too (as in 20261206000000_publish_stack_edits).
create or replace function public.stacks_edited_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.title, new.description, new.description_mentions, new.sections, new.theme_emoji, new.theme_color, new.is_place, new.location, new.categories, new.visibility)
     is distinct from
     (old.title, old.description, old.description_mentions, old.sections, old.theme_emoji, old.theme_color, old.is_place, old.location, old.categories, old.visibility) then
    new.edited_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke execute on function public.stacks_edited_at() from public, anon, authenticated;

-- Notifications.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost', 'stack_mention'));
create unique index if not exists notifications_stack_mention_uniq on public.notifications (recipient_id, stack_id)
  where type = 'stack_mention';

-- Who has been told about being mentioned in which Stack (kept when the notification is read or deleted).
create table if not exists private.stack_mention_notices (
  stack_id     uuid not null references public.stacks (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  at           timestamptz not null default now(),
  primary key (stack_id, recipient_id)
);
create index if not exists stack_mention_notices_recipient_idx on private.stack_mention_notices (recipient_id);
alter table private.stack_mention_notices enable row level security;
revoke all on private.stack_mention_notices from public, anon, authenticated;

create or replace function private.notify_stack_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r uuid;
  n int;
begin
  if new.status <> 'published' or coalesce(new.visibility, 'public') <> 'public' then
    return null;
  end if;
  for r in
    select x.id from (
      select (m ->> 'id')::uuid as id, min(o) as first
        from (
          select m, 0 as o from jsonb_array_elements(coalesce(new.description_mentions, '[]'::jsonb)) m
          union all
          select m, so * 1000 + lo from jsonb_array_elements(new.sections) with ordinality as s(sec, so),
                 jsonb_array_elements(sec -> 'lines') with ordinality as l(ln, lo),
                 jsonb_array_elements(coalesce(ln -> 'mentions', '[]'::jsonb)) m
        ) a
       group by 1
    ) x
     where x.id <> new.author_id
       and exists (select 1 from public.profiles p where p.id = x.id)
       and not public.blocked_between(x.id, new.author_id)
       and not exists (select 1 from private.stack_mention_notices k where k.stack_id = new.id and k.recipient_id = x.id)
     order by x.first
     limit 20
  loop
    insert into private.stack_mention_notices (stack_id, recipient_id) values (new.id, r) on conflict do nothing;
    get diagnostics n = row_count;
    continue when n = 0;
    insert into public.notifications (recipient_id, actor_id, type, stack_id, metadata)
    values (r, new.author_id, 'stack_mention', new.id, jsonb_build_object('stack_title', new.title))
    on conflict do nothing;
  end loop;
  return null;
end;
$$;
revoke execute on function private.notify_stack_mentions() from public, anon, authenticated;

drop trigger if exists stacks_notify_mentions on public.stacks;
create trigger stacks_notify_mentions
  after insert or update of sections, description_mentions, visibility, status on public.stacks
  for each row execute function private.notify_stack_mentions();

commit;

notify pgrst, 'reload schema';

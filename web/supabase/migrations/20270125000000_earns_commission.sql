-- "Earns commission" (commission pack, Javonie Dec 30): a creator turns on "I earn from links in this Stack" on
-- Finalize, and readers see a small tag. Nobody's links are changed, added to or tracked.
--   1. stacks.earns_commission: on or off; every Stack there is starts off (no tag).
--   2. A remix (Javonie Dec 30): stacks.origin_links are the remix's links that were also in the original when it was
--      published (fixed then). stacks.origin_earners maps each of those links that an earlier creator earns from, through
--      every remix in between, to those creators' profile ids, nearest first (Javonie Dec 31: A earns, B remixes A
--      with the switch off, C remixes B: C still shows A's). It follows the earlier Stacks' later changes while
--      they're there, and is kept once one is deleted. The tag shows while any of its links is still in the Stack
--      (the app checks that).
--   3. publish_draft and publish_stack_edit take p_earns_commission. Only they write stacks (no direct writes), and
--      each checks the Stack is the caller's, so only the owner sets it. Left out (an older app version), a new Stack
--      is off and an edit keeps the setting. Like the theme, it doesn't mark the Stack "Updated".
--
-- Rollback: supabase/rollbacks/20270125000000_earns_commission.down.sql.

alter table public.stacks add column if not exists earns_commission boolean not null default false;
alter table public.stacks add column if not exists origin_links text[] not null default '{}';
alter table public.stacks add column if not exists origin_earners jsonb not null default '{}';

-- One web address as a comparable key: lower case, no scheme, no "www.", no closing punctuation or slash
-- (the app's lib/commission.ts linkKey does the same).
create or replace function public.link_key(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(regexp_replace(lower(btrim(coalesce(p_url, ''))), '^(https?://)?(www\.)?', ''), '[.,;:!?)\]/]+$', ''), '')
$$;

-- Every link in a Stack's sections, as keys: each pick's links, its links on words or in the text, and web addresses
-- typed in its heading or subheading (the same pattern as the app's lib/format.ts URL_RE).
create or replace function public.stack_link_keys(p_sections jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with lines as (
    select l
      from jsonb_array_elements(case when jsonb_typeof(p_sections) = 'array' then p_sections else '[]'::jsonb end) sec,
           jsonb_array_elements(case when jsonb_typeof(sec -> 'lines') = 'array' then sec -> 'lines' else '[]'::jsonb end) l
  ),
  urls as (
    select l ->> 'link' as u from lines
    union all
    select x ->> 'url' from lines, jsonb_array_elements(case when jsonb_typeof(l -> 'links') = 'array' then l -> 'links' else '[]'::jsonb end) x
    union all
    select x ->> 'url' from lines, jsonb_array_elements(case when jsonb_typeof(l -> 'textLinks') = 'array' then l -> 'textLinks' else '[]'::jsonb end) x
    union all
    select m[1] from lines, regexp_matches(coalesce(l ->> 'text', '') || ' ' || coalesce(l ->> 'note', ''),
      '((?:https?://|www\.)[^\s*]+|\y[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|co|jp|world|app|dev|me|ly|tv|uk)\y(?:/[^\s*]*)?)', 'gi') m
  )
  select coalesce(array_agg(distinct k order by k), '{}')
    from (select public.link_key(u) as k from urls) keys
   where k is not null
$$;

-- What a remix inherits from the Stack it remixes (p_links: the remix's origin_links; p_up: that Stack's own
-- origin_earners): for each link, who earns from it, nearest first. That Stack's creator when its switch is on, then
-- whoever earns from it further up. Links nobody earns from are left out.
create or replace function public.inherited_commission(p_links text[], p_earns boolean, p_author uuid, p_up jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  res jsonb := '{}';
  k   text;
  ids jsonb;
begin
  foreach k in array coalesce(p_links, '{}') loop
    ids := case when p_earns then jsonb_build_array(p_author) else '[]'::jsonb end;
    if coalesce(p_up, '{}'::jsonb) ? k then
      ids := ids || coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(p_up -> k) with ordinality x(e, n)
                               where not ids @> jsonb_build_array(e)), '[]'::jsonb);
    end if;
    if jsonb_array_length(ids) > 0 then
      res := res || jsonb_build_object(k, ids);
    end if;
  end loop;
  return res;
end;
$$;

-- A Stack's commission reaches its remixes, and theirs reach their own remixes in turn (this trigger fires again on
-- each remix it changes). They keep the last values once it's deleted.
create or replace function public.stacks_commission_to_remixes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stacks r
     set origin_earners = public.inherited_commission(r.origin_links, new.earns_commission, new.author_id, new.origin_earners)
   where r.forked_from_id = new.id
     and r.origin_earners is distinct from
         public.inherited_commission(r.origin_links, new.earns_commission, new.author_id, new.origin_earners);
  return null;
end;
$$;
revoke execute on function public.stacks_commission_to_remixes() from public, anon, authenticated;
drop trigger if exists stacks_commission_to_remixes on public.stacks;
create trigger stacks_commission_to_remixes
  after update of earns_commission, origin_earners on public.stacks
  for each row
  when (old.earns_commission is distinct from new.earns_commission or old.origin_earners is distinct from new.origin_earners)
  execute function public.stacks_commission_to_remixes();

-- publish_draft: as in 20270114000000_bold_heads.sql, with p_earns_commission and a remix's origin links.
drop function if exists public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb, boolean);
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
  p_description_mentions jsonb default null,
  p_bold_heads  boolean default true,
  p_earns_commission boolean default null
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
  keys   text[] := public.stack_link_keys(coalesce(p_sections, '[]'::jsonb));
  orig   stacks;
  olinks text[] := '{}';
  earner jsonb := '{}';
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
  -- A remix: its links that are also in the original, and those someone earlier earns from.
  if forked is not null then
    select * into orig from stacks where id = forked;
    olinks := array(select k from unnest(keys) k where k = any (public.stack_link_keys(orig.sections)) order by k);
    earner := public.inherited_commission(olinks, orig.earns_commission, orig.author_id, orig.origin_earners);
  end if;

  insert into stacks (id, author_id, title, description, sections, status, forked_from_id, style, visibility, location,
                      theme_emoji, theme_color, is_place, categories, description_mentions, bold_heads,
                      earns_commission, origin_links, origin_earners)
  values (p_id, uid, btrim(p_title), descr, coalesce(p_sections, '[]'::jsonb), 'published', forked,
          coalesce(p_style, 'numbered'), coalesce(p_visibility, 'public'), loc,
          p_theme_emoji, p_theme_color, place, cats, coalesce(p_description_mentions, '[]'::jsonb),
          coalesce(p_bold_heads, true),
          coalesce(p_earns_commission, false),
          olinks, earner);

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
revoke execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb, boolean, boolean) from public, anon;
grant execute on function public.publish_draft(uuid, text, jsonb, text[], text, text, text, text, text, text, boolean, text[], uuid, jsonb, boolean, boolean) to authenticated;

-- publish_stack_edit: as in 20270114000000_bold_heads.sql, with p_earns_commission (a remix's origin links stay as
-- they were at publish).
drop function if exists public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb, boolean);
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
  p_description_mentions jsonb default null,
  p_bold_heads   boolean default null,
  p_earns_commission boolean default null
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

  -- The switch: left out (an older app version), it stays as it was.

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
           bold_heads = coalesce(p_bold_heads, st.bold_heads),
           earns_commission = coalesce(p_earns_commission, st.earns_commission),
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
           bold_heads = coalesce(p_bold_heads, st.bold_heads),
           earns_commission = coalesce(p_earns_commission, st.earns_commission),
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
revoke execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb, boolean, boolean) from public, anon;
grant execute on function public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean, jsonb, boolean, boolean) to authenticated;

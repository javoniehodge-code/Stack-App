-- Publishing an edit safely (create flow v4, V8). Additive: a new column, table and functions; apply_stack_edit keeps
-- its signature for older app versions.
--
-- * stacks.edited_at: when the Stack's title, description, picks, theme, place, city, categories or privacy last
--   changed (a trigger; counts and other columns don't move it). The editor keeps it as the version an edit began
--   from. updated_at still moves only for the title, description or picks (the "Updated" date).
-- * publish_stack_edit(): the owner's whole edit in one transaction: content (written only when it changed, so only
--   then does the Stack say Updated), theme, place, city, categories and privacy. It refuses when the Stack changed
--   since the edit began ("this stack changed on another device", 40001) unless p_force (Replace with my version). It
--   never touches the slug, published_at, shared_at, update_note, profile_position or counts, so the Stack keeps its
--   address and its place in feeds and on the profile. It removes the edit draft.
-- * edit_attempts: every attempt's outcome, applied or stopped, kept for 30 days. An attempt that already went
--   through returns without writing again, even after later edits (so a replayed "Replace with my version" can't undo
--   them); a stopped one is refused, however many are stopped after it.
-- * edit_status(): after a lost reply, waits for an edit of this Stack that's still running, then says whether this
--   attempt was applied; if not, it's stopped, so it can't arrive later and overwrite.
-- * apply_stack_edit() (older app versions): p_share is ignored. Sharing an update would resurface the Stack, which
--   editing no longer does (agreed Nov 29): it saves the edit like any other.
-- Release: this migration first, then the app. Rollback: docs/v8-release.md.

begin;

alter table public.stacks add column if not exists edited_at timestamptz;
-- Each edit attempt's outcome: applied (a repeat returns without writing) or stopped by edit_status (refused for
-- good). Only the functions below use it.
create table if not exists public.edit_attempts (
  stack_id uuid not null references public.stacks (id) on delete cascade,
  attempt  uuid not null,
  outcome  text not null check (outcome in ('applied', 'stopped')),
  at       timestamptz not null default now(),
  primary key (stack_id, attempt)
);
alter table public.edit_attempts enable row level security;
revoke all on public.edit_attempts from public, anon, authenticated;
update public.stacks set edited_at = updated_at where edited_at is null;
alter table public.stacks alter column edited_at set default now();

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
revoke execute on function public.stacks_edited_at() from public, anon, authenticated;

drop trigger if exists stacks_edited_at on public.stacks;
create trigger stacks_edited_at
  before update on public.stacks
  for each row execute function public.stacks_edited_at();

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
    raise exception 'this stack changed on another device' using errcode = '40001';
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

-- After an edit's reply was lost: 'applied', 'not_applied' (now stopped, so it can't arrive later) or 'gone' (the
-- Stack isn't the caller's published Stack any more). Waits for an edit of this Stack that's still running.
create or replace function public.edit_status(p_id uuid, p_attempt uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid  uuid := auth.uid();
  st   stacks;
  seen text;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into st from stacks where id = p_id and author_id = uid and status = 'published' for update;
  if not found then
    return 'gone';
  end if;
  select a.outcome into seen from edit_attempts a where a.stack_id = p_id and a.attempt = p_attempt;
  if seen = 'applied' then
    return 'applied';
  end if;
  if p_attempt is not null and seen is null then
    insert into edit_attempts (stack_id, attempt, outcome) values (p_id, p_attempt, 'stopped');
    delete from edit_attempts where stack_id = p_id and at < now() - interval '30 days';
  end if;
  return 'not_applied';
end;
$$;
revoke execute on function public.edit_status(uuid, uuid) from public, anon;
grant execute on function public.edit_status(uuid, uuid) to authenticated;

-- Older app versions: as in 20261202000000_easier_publish_edit_finalize, but p_share is ignored (no resurfacing).
create or replace function public.apply_stack_edit(
  p_id          uuid,
  p_title       text,
  p_description text,
  p_sections    jsonb,
  p_share       boolean default false,
  p_note        text default '',
  p_theme_emoji text default null,
  p_theme_color text default null,
  p_is_place    boolean default null,
  p_location    text default null,
  p_categories  text[] default null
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
  note    text := btrim(coalesce(p_note, ''));
  shared  timestamptz;
  emoji   text;
  color   text;
  place   boolean;
  loc     text;
  cats    text[];
  changed boolean;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into st from stacks where id = p_id and author_id = uid and status = 'published' for update;
  if not found then
    raise exception 'stack not found' using errcode = 'P0002';
  end if;
  -- Left out: keep what the Stack has.
  emoji := coalesce(p_theme_emoji, st.theme_emoji);
  color := coalesce(p_theme_color, st.theme_color);
  place := coalesce(p_is_place, st.is_place);
  loc   := btrim(coalesce(p_location, st.location, ''));
  cats  := coalesce(p_categories, st.categories, '{}');
  if char_length(descr) > 160 then
    raise exception 'descriptions are limited to 160 characters' using errcode = '22023';
  end if;
  if char_length(note) > 40 then
    raise exception 'update notes are limited to 40 characters' using errcode = '22023';
  end if;
  if emoji is not null and not (emoji = any (public.theme_emojis())) then
    raise exception 'pick one of the theme emoji' using errcode = '22023';
  end if;
  if color is not null and not (color = any (public.theme_colors())) then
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

  -- The content, only when it changed (writing it moves the edit date).
  if changed then
    update stacks
       set title = btrim(p_title),
           description = descr,
           sections = coalesce(p_sections, '[]'::jsonb)
     where id = p_id;
  end if;
  -- The Finalize choices: these columns don't move the edit date.
  update stacks
     set theme_emoji = emoji,
         theme_color = color,
         is_place = place,
         location = loc,
         categories = cats
   where id = p_id
  returning shared_at into shared;

  delete from drafts where edit_of = p_id and owner_id = uid;
  delete from stacks where edit_of = p_id and author_id = uid;
  return shared;
end;
$$;

revoke execute on function public.apply_stack_edit(uuid, text, text, jsonb, boolean, text, text, text, boolean, text, text[]) from public, anon;
grant execute on function public.apply_stack_edit(uuid, text, text, jsonb, boolean, text, text, text, boolean, text, text[]) to authenticated;

commit;

notify pgrst, 'reload schema';

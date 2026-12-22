-- Rollback of migrations/20270107000000_themes_20_only.sql. Lists take any emoji again and editing a Stack can keep
-- its own emoji, as before. The emoji the migration gave to old Stacks, lists and drafts stay (the old ones aren't
-- kept anywhere), and the switch's leftovers (old_theme_emojis(), the old-value triggers) aren't put back: nothing
-- needs them. Run by hand, then: supabase migration repair --status reverted 20270107000000

begin;

alter table public.buckets drop constraint if exists buckets_theme_emoji;

create or replace function private.bucket_fields(p_name text, p_emoji text, p_color text, p_visibility text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 40 then
    raise exception 'a bucket needs a name of 1 to 40 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(p_emoji, '')) not between 1 and 16 then
    raise exception 'a bucket needs an emoji' using errcode = '22023';
  end if;
  if p_color is null or not (p_color = any (public.theme_colors())) then
    raise exception 'a bucket needs one of the theme colours' using errcode = '22023';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'who can see it is public, unlisted or private' using errcode = '22023';
  end if;
  return v_name;
end $$;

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
  -- One of the 20, or the emoji this Stack already has (one from before the 20 stays when it's edited).
  if p_theme_emoji is null or not (p_theme_emoji = any (public.theme_emojis()) or p_theme_emoji = st.theme_emoji) then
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

commit;

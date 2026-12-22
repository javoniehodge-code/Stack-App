-- Lists and Stacks use one set of themes (Javonie, Dec 22): the 20 theme emoji and the 8 theme colours, nothing
-- older. Lists used to offer their own 16 emoji, and Stacks from before the 20 could keep their old emoji.
--   1. Everything still saved with an old emoji (Stacks, lists, drafts) gets one of the 20: the nearest for the old
--      ones that have one, otherwise the one its title suggests (as the app's suggestEmoji does), otherwise 🎨.
--      Colours are already all among the 8 (20261229000000_categories_20); a draft with any other colour gets Sunflower.
--   2. Only the 20 and the 8 are accepted from now on: a list's emoji is checked like a Stack's, and editing a Stack
--      can no longer keep an emoji from before the 20.
--   3. What 20261229000000_categories_20 left behind for the switch is dropped: public.old_theme_emojis(), the
--      triggers that turned old categories and colours into new ones as they were written, and their functions.
--
-- Run after the app that offers lists the 20 emoji is live (PR 244): an older app would offer old emoji and be refused.
-- Rollback: rollbacks/20270107000000_themes_20_only.down.sql.

begin;

-- 1. The emoji, in a function that lives only for this migration.
create function pg_temp.emoji_20(e text, title text) returns text language sql immutable as $$
  select case
    when e = any (public.theme_emojis()) then e
    when e = '📖' then '📚'
    when e in ('🍸', '☕', '🌮') then '🍜'
    when e = '🛍️' then '👗'
    when e = '🖥️' then '🔬'
    when e in ('🌴', '🏖️') then '✈️'
    when e = '🏔️' then '🌿'
    when e in ('🎤', '🎶') then '🎧'
    when lower(title) ~ 'sport|nba|nfl|mlb|nhl|soccer|football|basketball|baseball|hockey|tennis|golf' then '⚾🏈🏀'
    when lower(title) ~ 'ramen|noodle|food|eat|restaurant|brunch|taco|coffee|caf[eé]|bar|drink|cocktail|wine|mezcal' then '🍜'
    when lower(title) ~ 'book|read|writ' then '📚'
    when lower(title) ~ 'travel|trip|city|spots|guide|beach|island|tropical' then '✈️'
    when lower(title) ~ 'fashion|outfit|beauty|style|etsy|shop|gift|finds' then '👗'
    when lower(title) ~ 'desk|tech|setup|science' then '🔬'
    when lower(title) ~ 'podcast|music|playlist|album' then '🎧'
    when lower(title) ~ 'film|movie|tv|show' then '🎬'
    when lower(title) ~ 'game' then '🎮'
    else '🎨' end $$;

-- Without moving edited_at (stacks_edited_at), so an editor open on one of them doesn't see a change from elsewhere.
alter table public.stacks disable trigger stacks_edited_at;
update public.stacks set theme_emoji = pg_temp.emoji_20(theme_emoji, title)
 where theme_emoji is not null and not (theme_emoji = any (public.theme_emojis()));
alter table public.stacks enable trigger stacks_edited_at;
update public.buckets set emoji = pg_temp.emoji_20(emoji, name)
 where not (emoji = any (public.theme_emojis()));
-- Drafts, without stamping updated_at (drafts_before_write), so the Drafts lists keep their order.
alter table public.drafts disable trigger drafts_before_write;
update public.drafts d
   set content = jsonb_set(d.content, '{theme,emoji}', to_jsonb(pg_temp.emoji_20(d.content #>> '{theme,emoji}', coalesce(d.content ->> 'title', ''))))
 where jsonb_typeof(d.content #> '{theme,emoji}') = 'string'
   and not (d.content #>> '{theme,emoji}' = any (public.theme_emojis()));
update public.drafts d
   set content = jsonb_set(d.content, '{theme,color}', to_jsonb('#f6c45d'::text))
 where jsonb_typeof(d.content #> '{theme,color}') = 'string'
   and not (d.content #>> '{theme,color}' = any (public.theme_colors()));
alter table public.drafts enable trigger drafts_before_write;

-- 2. Only the 20 and the 8.
alter table public.stacks drop constraint stacks_theme_emoji_valid;
alter table public.stacks add constraint stacks_theme_emoji_valid check (theme_emoji is null or theme_emoji = any (public.theme_emojis()));
alter table public.buckets add constraint buckets_theme_emoji check (emoji = any (public.theme_emojis()));

-- The checks shared by create_bucket and update_bucket: as in 20261229000000_categories_20.sql, with the 20 emoji.
create or replace function private.bucket_fields(p_name text, p_emoji text, p_color text, p_visibility text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 40 then
    raise exception 'a bucket needs a name of 1 to 40 characters' using errcode = '22023';
  end if;
  if p_emoji is null or not (p_emoji = any (public.theme_emojis())) then
    raise exception 'a bucket needs one of the theme emoji' using errcode = '22023';
  end if;
  if p_color is null or not (p_color = any (public.theme_colors())) then
    raise exception 'a bucket needs one of the theme colours' using errcode = '22023';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'who can see it is public, unlisted or private' using errcode = '22023';
  end if;
  return v_name;
end $$;

-- publish_stack_edit: as in 20261229000000_categories_20.sql, except that the emoji must be one of the 20 (a Stack
-- can no longer keep an older one).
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


-- 3. Leftovers from the switch to the 20 categories, 8 colours and 20 emoji.
drop trigger if exists stacks_categories_20 on public.stacks;
drop trigger if exists buckets_color_8 on public.buckets;
drop function if exists private.stacks_categories_20();
drop function if exists private.buckets_color_8();
drop function if exists private.categories_20(text[]);
drop function if exists private.category_20(text);
drop function if exists private.color_8(text);
drop function if exists public.old_theme_emojis();

-- Nothing old is left (an error stops the migration and changes nothing).
do $$ begin
  if exists (select 1 from public.stacks where theme_emoji is not null and not (theme_emoji = any (public.theme_emojis())))
     or exists (select 1 from public.buckets where not (emoji = any (public.theme_emojis())))
     or exists (select 1 from public.drafts where jsonb_typeof(content #> '{theme,emoji}') = 'string'
                                             and not (content #>> '{theme,emoji}' = any (public.theme_emojis()))) then
    raise exception 'an old theme emoji is still saved';
  end if;
end $$;

commit;

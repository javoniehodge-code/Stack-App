-- Explore pack § 1, 3, 4: 20 categories (replacing 12), 8 theme colours (replacing 6) and 20 theme emoji (the
-- categories' own, replacing 12). Additive: existing Stacks keep their categories under the new names, their colours
-- and buckets' move to the nearest of the 8, and they keep the emoji they have even when it's no longer offered
-- (publishing a new Stack with one is refused; editing a Stack can keep its own). Drafts follow the same renames.
-- Sports' emoji is the text '⚾🏈🏀' (drawn as a cluster by the app).
--
-- Rollback: rollback/20261229000000_categories_20.down.sql.

-- Explore pack § 1, 3, 4: 20 categories (replacing 12), 8 theme colours (replacing 6) and 20 theme emoji (the
-- categories' own, replacing 12). Additive: existing Stacks keep their categories under the new names, their colours
-- and buckets' move to the nearest of the 8, and they keep the emoji they have even when it's no longer offered.
-- Drafts follow the same renames. Sports' emoji is the text '⚾🏈🏀' (drawn as a cluster by the app).
--
-- Released in two steps so publishing never stops (Javonie, Dec 16: the app and the database go out together):
--   1. This one, before the app: the database takes both the old and the new values. Old categories and colours are
--      turned into the new ones as they're written (stacks_categories_20, buckets_color_8), so the app still live
--      keeps publishing, and everything already saved moves now.
--   2. The app (PR 207) deploys.
--   3. 20261230000000_categories_20_final.sql, once the new app is live: only the new values are offered, and a new
--      Stack can't publish with an old emoji (editing a Stack can keep its own).
--
-- Rollback: rollback/20261229000000_categories_20.down.sql.

begin;

-- The new lists are the app's THEME_EMOJIS, THEME_COLORS and CATEGORIES (web/src/lib/format.ts).
-- Emoji offered before the 20: still allowed on a Stack that has one.
create or replace function public.old_theme_emojis() returns text[] language sql immutable set search_path = ''
as $$ select array['🍸', '🍜', '☕', '📖', '✈️', '🛍️', '🖥️', '🎧', '🌮', '🌴', '🎨', '✨'] $$;
grant execute on function public.old_theme_emojis() to anon, authenticated;

-- Until step 3, what publishing (publish_draft, publish_stack_edit, bucket_fields) and the tables accept: the new
-- values and the old ones.
create or replace function public.theme_emojis() returns text[] language sql immutable set search_path = ''
as $$ select array['🎨', '📚', '💼', '🎓', '🎟️', '👗', '🎬', '💰', '🍜', '🎮', '💪', '🏡', '🎧', '📰', '🌿', '👨‍👩‍👧', '🕊️',
                   '🔬', '⚾🏈🏀', '✈️'] || array['🍸', '☕', '📖', '🛍️', '🖥️', '🌮', '🌴', '✨'] $$;
create or replace function public.theme_colors() returns text[] language sql immutable set search_path = ''
as $$ select array['#f6c45d', '#ffb199', '#ff9ecb', '#c9b8ff', '#a9c7ff', '#8fe0b8', '#dde07c', '#ff9d94'] || array['oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)',
                                               'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)'] $$;
create or replace function public.stack_categories_list() returns text[] language sql immutable set search_path = ''
as $$ select array['Art & Design', 'Books & Writing', 'Business & Careers', 'Education', 'Events', 'Fashion & Beauty',
                   'Film, TV & Audio', 'Finance', 'Food & Drink', 'Games', 'Health & Fitness', 'Home', 'Music', 'News',
                   'Nature', 'Family', 'Beliefs', 'Science & Tech', 'Sports', 'Travel'] || array['Technology', 'Business & Money', 'Learning', 'Health & Wellness',
                   'Travel & Places', 'Style & Shopping', 'Home & Living', 'Entertainment & Culture', 'Sports & Outdoors',
                   'Games & Hobbies'] $$;

-- An old category's new name (a current one stays as it is).
create or replace function private.category_20(c text) returns text language sql immutable set search_path = ''
as $$ select case c
  when 'Technology' then 'Science & Tech'
  when 'Business & Money' then 'Business & Careers'
  when 'Learning' then 'Education'
  when 'Health & Wellness' then 'Health & Fitness'
  when 'Travel & Places' then 'Travel'
  when 'Style & Shopping' then 'Fashion & Beauty'
  when 'Home & Living' then 'Home'
  when 'Entertainment & Culture' then 'Film, TV & Audio'
  when 'Sports & Outdoors' then 'Sports'
  when 'Games & Hobbies' then 'Games'
  else c end $$;
-- An old theme colour's nearest of the 8 (anything else stays as it is, so the checks still refuse a wrong one).
create or replace function private.color_8(c text) returns text language sql immutable set search_path = ''
as $$ select case
  when c = any (array['#f6c45d', '#ffb199', '#ff9ecb', '#c9b8ff', '#a9c7ff', '#8fe0b8', '#dde07c', '#ff9d94']) then c
  when c = 'oklch(86% 0.13 85)' then '#f6c45d'
  when c = 'oklch(84% 0.12 40)' then '#ffb199'
  when c = 'oklch(84% 0.09 260)' then '#a9c7ff'
  when c = 'oklch(85% 0.1 160)' then '#8fe0b8'
  when c = 'oklch(85% 0.1 340)' then '#ff9ecb'
  when c = 'oklch(88% 0.12 110)' then '#dde07c'
  else c end $$;
create or replace function private.categories_20(cats text[]) returns text[] language sql immutable set search_path = ''
as $$ select coalesce(array_agg(n order by o), '{}') from (
         select private.category_20(c) n, min(o) o from unnest(cats) with ordinality x(c, o) group by 1) y $$;
revoke execute on function private.category_20(text), private.color_8(text), private.categories_20(text[]) from public, anon, authenticated;

-- Stacks: the checks off while their rows move, then back on with the new lists.
alter table public.stacks drop constraint if exists stacks_theme_emoji_valid;
alter table public.stacks drop constraint if exists stacks_theme_color_valid;
alter table public.stacks drop constraint if exists stacks_categories_valid;
-- Without moving their edit version (stacks_edited_at): an open edit of one isn't "changed on another device".
alter table public.stacks disable trigger stacks_edited_at;
update public.stacks set categories = private.categories_20(categories)
 where categories is distinct from private.categories_20(categories);
-- The two Stacks that were Entertainment & Culture are album lists: Music (Javonie, Dec 16). By id, so nothing else
-- moves; absent ids (another database) change nothing.
update public.stacks set categories = array_replace(categories, 'Film, TV & Audio', 'Music')
 where id in ('39f3c85e-f70e-4978-a81e-55510647bd05', 'bf6bc881-f514-49f3-b6a0-9b82c93bdd55')
   and 'Film, TV & Audio' = any (categories) and not ('Music' = any (categories));
update public.stacks set theme_color = private.color_8(theme_color)
 where theme_color is not null and theme_color is distinct from private.color_8(theme_color);
alter table public.stacks enable trigger stacks_edited_at;
alter table public.stacks add constraint stacks_theme_emoji_valid
  check (theme_emoji is null or theme_emoji = any (public.theme_emojis() || public.old_theme_emojis()));
alter table public.stacks add constraint stacks_theme_color_valid check (theme_color is null or theme_color = any (public.theme_colors()));
alter table public.stacks add constraint stacks_categories_valid
  check (cardinality(categories) <= 2 and categories <@ public.stack_categories_list());

-- Buckets: the same 8 colours.
alter table public.buckets drop constraint if exists buckets_color;
update public.buckets set color = private.color_8(color) where color is distinct from private.color_8(color);
alter table public.buckets add constraint buckets_color check (color = any (public.theme_colors()));

-- Drafts (their content's categories and theme colour), so a draft keeps its choices under the new names. Without
-- stamping updated_at (drafts_before_write), so the Drafts lists keep their order.
alter table public.drafts disable trigger drafts_before_write;
update public.drafts d
   set content = jsonb_set(d.content, '{categories}', to_jsonb(private.categories_20(array(select jsonb_array_elements_text(d.content -> 'categories')))))
 where jsonb_typeof(d.content -> 'categories') = 'array'
   and d.content -> 'categories' is distinct from to_jsonb(private.categories_20(array(select jsonb_array_elements_text(d.content -> 'categories'))));
update public.drafts d
   set content = jsonb_set(d.content, '{theme,color}', to_jsonb(private.color_8(d.content #>> '{theme,color}')))
 where jsonb_typeof(d.content #> '{theme,color}') = 'string'
   and d.content #>> '{theme,color}' is distinct from private.color_8(d.content #>> '{theme,color}');
alter table public.drafts enable trigger drafts_before_write;

-- The checks shared by create_bucket and update_bucket: as in 20261213000000_buckets.sql, with theme_colors().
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

-- Old categories and colours become the new ones as they're written, whoever writes them (the app still live before
-- step 2, an old tab): Stacks' categories and theme colour, buckets' colour.
create or replace function private.stacks_categories_20() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.categories := private.categories_20(coalesce(new.categories, '{}'));
  if new.theme_color is not null then
    new.theme_color := private.color_8(new.theme_color);
  end if;
  return new;
end $$;
drop trigger if exists stacks_categories_20 on public.stacks;
create trigger stacks_categories_20 before insert or update of categories, theme_color on public.stacks
  for each row execute function private.stacks_categories_20();
create or replace function private.buckets_color_8() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.color := private.color_8(new.color);
  return new;
end $$;
drop trigger if exists buckets_color_8 on public.buckets;
create trigger buckets_color_8 before insert or update of color on public.buckets
  for each row execute function private.buckets_color_8();
revoke execute on function private.stacks_categories_20(), private.buckets_color_8() from public, anon, authenticated;

-- publish_stack_edit: as in 20261220000000_stack_mentions.sql, except that a Stack can keep its own emoji (one from
-- before the 20). publish_draft is unchanged: after step 3 a new Stack takes one of the 20.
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

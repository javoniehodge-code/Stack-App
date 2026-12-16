-- Rollback for 20261229000000_categories_20.sql (roll back 20261230000000_categories_20_final first, if applied).
-- Run by hand, then mark the migration reverted:
--   supabase migration repair --status reverted 20261229000000
-- Puts back the 12 categories, 6 colours and 12 emoji. Lossy: categories with no old name (Books & Writing, Events,
-- Finance, Music, News, Nature, Family, Beliefs) are dropped from Stacks and drafts, emoji outside the old 12 are
-- cleared (the app then shows the one the title suggests), and colours go to the nearest of the 6.

begin;

create or replace function public.theme_emojis() returns text[] language sql immutable set search_path = ''
as $$ select array['🍸', '🍜', '☕', '📖', '✈️', '🛍️', '🖥️', '🎧', '🌮', '🌴', '🎨', '✨'] $$;
create or replace function public.theme_colors() returns text[] language sql immutable set search_path = ''
as $$ select array['oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)', 'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)'] $$;
create or replace function public.stack_categories_list() returns text[] language sql immutable set search_path = ''
as $$ select array['Art & Design', 'Technology', 'Business & Money', 'Learning', 'Health & Wellness', 'Food & Drink',
                   'Travel & Places', 'Style & Shopping', 'Home & Living', 'Entertainment & Culture', 'Sports & Outdoors',
                   'Games & Hobbies'] $$;

create or replace function pg_temp.category_12(c text) returns text language sql immutable as $$ select case c
  when 'Science & Tech' then 'Technology'
  when 'Business & Careers' then 'Business & Money'
  when 'Education' then 'Learning'
  when 'Health & Fitness' then 'Health & Wellness'
  when 'Travel' then 'Travel & Places'
  when 'Fashion & Beauty' then 'Style & Shopping'
  when 'Home' then 'Home & Living'
  when 'Film, TV & Audio' then 'Entertainment & Culture'
  when 'Sports' then 'Sports & Outdoors'
  when 'Games' then 'Games & Hobbies'
  when 'Art & Design' then c
  when 'Food & Drink' then c
  else null end $$;
create or replace function pg_temp.categories_12(cats text[]) returns text[] language sql immutable as $$
  select coalesce(array_agg(n order by o), '{}') from (
    select pg_temp.category_12(c) n, min(o) o from unnest(cats) with ordinality x(c, o)
     where pg_temp.category_12(c) is not null group by 1) y $$;
create or replace function pg_temp.color_6(c text) returns text language sql immutable as $$ select case c
  when '#f6c45d' then 'oklch(86% 0.13 85)'
  when '#ffb199' then 'oklch(84% 0.12 40)'
  when '#ff9ecb' then 'oklch(85% 0.1 340)'
  when '#c9b8ff' then 'oklch(84% 0.09 260)'
  when '#a9c7ff' then 'oklch(84% 0.09 260)'
  when '#8fe0b8' then 'oklch(85% 0.1 160)'
  when '#dde07c' then 'oklch(88% 0.12 110)'
  when '#ff9d94' then 'oklch(84% 0.12 40)'
  else c end $$;

alter table public.stacks drop constraint if exists stacks_theme_emoji_valid;
alter table public.stacks drop constraint if exists stacks_theme_color_valid;
alter table public.stacks drop constraint if exists stacks_categories_valid;
alter table public.stacks disable trigger stacks_edited_at;
update public.stacks set categories = pg_temp.categories_12(categories);
update public.stacks set theme_color = pg_temp.color_6(theme_color) where theme_color is not null;
update public.stacks set theme_emoji = null where theme_emoji is not null and not (theme_emoji = any (public.theme_emojis()));
alter table public.stacks enable trigger stacks_edited_at;
alter table public.stacks add constraint stacks_theme_emoji_valid check (theme_emoji is null or theme_emoji = any (public.theme_emojis()));
alter table public.stacks add constraint stacks_theme_color_valid check (theme_color is null or theme_color = any (public.theme_colors()));
alter table public.stacks add constraint stacks_categories_valid
  check (cardinality(categories) <= 2 and categories <@ public.stack_categories_list());

alter table public.buckets drop constraint if exists buckets_color;
update public.buckets set color = pg_temp.color_6(color);
alter table public.buckets add constraint buckets_color check (color in ('oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)',
                                                                      'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)'));

alter table public.drafts disable trigger drafts_before_write;
update public.drafts d
   set content = jsonb_set(d.content, '{categories}', to_jsonb(pg_temp.categories_12(array(select jsonb_array_elements_text(d.content -> 'categories')))))
 where jsonb_typeof(d.content -> 'categories') = 'array';
update public.drafts d
   set content = jsonb_set(d.content, '{theme,color}', to_jsonb(pg_temp.color_6(d.content #>> '{theme,color}')))
 where jsonb_typeof(d.content #> '{theme,color}') = 'string';
alter table public.drafts enable trigger drafts_before_write;

-- As in 20261213000000_buckets.sql.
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
  if p_color is null or p_color not in ('oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)',
                                        'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)') then
    raise exception 'a bucket needs one of the theme colours' using errcode = '22023';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'who can see it is public, unlisted or private' using errcode = '22023';
  end if;
  return v_name;
end $$;

-- As in 20261220000000_stack_mentions.sql.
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

drop trigger if exists stacks_categories_20 on public.stacks;
drop trigger if exists buckets_color_8 on public.buckets;
drop function if exists private.stacks_categories_20();
drop function if exists private.buckets_color_8();
drop function if exists private.categories_20(text[]);
drop function if exists private.category_20(text);
drop function if exists private.color_8(text);
drop function if exists public.old_theme_emojis();

commit;

-- Rollback of migrations/20261206000000_publish_stack_edits.sql (create flow v4, V8). Run it only after the app has
-- been rolled back to a version before V8 (that app saves edits with apply_stack_edit and doesn't call the functions
-- dropped here). It restores apply_stack_edit as in 20261202000000_easier_publish_edit_finalize (with Save & share)
-- and drops what V8 added. The new columns and the attempts table go too: they hold only version stamps and attempt ids, no content.

begin;

drop function if exists public.publish_stack_edit(uuid, timestamptz, text, text, jsonb, text, text, text, boolean, text, text[], uuid, boolean);
drop function if exists public.edit_status(uuid, uuid);
drop trigger if exists stacks_edited_at on public.stacks;
drop function if exists public.stacks_edited_at();
drop table if exists public.edit_attempts;
drop table if exists public.stopped_edit_attempts;
alter table public.stacks drop column if exists stopped_edit_attempt;
alter table public.stacks drop column if exists edit_attempt;
alter table public.stacks drop column if exists edited_at;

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
  if p_share then
    if not changed then
      raise exception 'change something before sharing an update' using errcode = '22023';
    end if;
    if st.visibility <> 'public' then
      raise exception 'only public stacks can share updates' using errcode = '22023';
    end if;
    if st.shared_at is not null and st.shared_at > now() - interval '7 days' then
      raise exception 'you can share an update once every 7 days' using errcode = '22023';
    end if;
  end if;

  -- The content, only when it changed (writing it moves the edit date).
  if changed then
    update stacks
       set title = btrim(p_title),
           description = descr,
           sections = coalesce(p_sections, '[]'::jsonb),
           shared_at = case when p_share then now() else shared_at end,
           update_note = case when p_share then note else update_note end,
           profile_position = case when p_share then null else profile_position end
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

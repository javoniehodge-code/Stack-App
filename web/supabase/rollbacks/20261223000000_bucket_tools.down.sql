-- Rollback for 20261223000000_bucket_tools.sql. Deletes every typed item and, for a pick in several buckets, all its
-- copies but the newest (one bucket per pick again); then puts back the one-bucket rule, the earlier functions
-- (from 20261213000000_buckets.sql: delete_bucket, add_bucket_picks, bucket_item_state, bucket_page, so a bucket opens
-- from its link only for its owner again, as 20261222000000 left it) and drops the new columns. Re-runnable.

begin;

drop function if exists public.add_bucket_note(uuid, text, uuid);
drop function if exists public.update_bucket_item(uuid, text, text);
drop function if exists public.move_bucket_items(uuid[], uuid);
drop function if exists public.set_bucket_show_sources(uuid, boolean);
drop function if exists private.own_bucket(uuid, uuid);

delete from public.bucket_items where kind = 'note' or pick_id is null;
delete from public.bucket_items i
 using public.bucket_items newer
 where newer.owner_id = i.owner_id and newer.pick_id = i.pick_id and newer.id <> i.id
   and (newer.created_at, newer.id) > (i.created_at, i.id);

alter table public.bucket_items drop constraint if exists bucket_items_kind;
drop index if exists public.bucket_items_pick_per_bucket;
drop index if exists public.bucket_items_pick;
alter table public.bucket_items alter column pick_id set not null;
alter table public.bucket_items drop column if exists kind;
alter table public.bucket_items drop constraint if exists bucket_items_pick_once;
alter table public.bucket_items add constraint bucket_items_pick_once unique (owner_id, pick_id);
alter table public.buckets drop column if exists show_sources;
alter table public.profiles drop column if exists unsorted_show_sources;

create or replace function public.delete_bucket(p_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := private.bucket_owner();
  base int;
  n    int;
begin
  perform 1 from public.buckets where id = p_id and owner_id = uid for update;
  if not found then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  select coalesce(max(position), 0) into base from public.bucket_items where owner_id = uid and bucket_id is null;
  with moved as (
    select id, row_number() over (order by position, created_at, id) as rn
      from public.bucket_items where owner_id = uid and bucket_id = p_id
  )
  update public.bucket_items i set bucket_id = null, position = base + moved.rn from moved where i.id = moved.id;
  get diagnostics n = row_count;
  delete from public.buckets where id = p_id and owner_id = uid;
  return n;
end $$;

create or replace function public.add_bucket_picks(p_bucket uuid, p_picks jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.bucket_owner();
  p      jsonb;
  s      public.stacks;
  ln     jsonb;
  author text;
  item   public.bucket_items;
  added  int := 0;
  moved  int := 0;
  kept   int := 0;
begin
  if jsonb_typeof(p_picks) is distinct from 'array' or jsonb_array_length(p_picks) not between 1 and 100 then
    raise exception 'between 1 and 100 picks' using errcode = '22023';
  end if;
  perform 1 from public.buckets where id = p_bucket and owner_id = uid for update;
  if not found then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  for p in select value from jsonb_array_elements(p_picks) loop
    select * into s from public.stacks where id = (p->>'stack')::uuid;
    -- Only an explicit yes lets it in: can_open_stack is null, not false, for someone signed out on a Private Stack.
    if s.id is null or s.status <> 'published' or public.can_open_stack(s) is not true then
      raise exception 'that stack isn''t available' using errcode = 'P0002';
    end if;
    select l into ln
      from jsonb_array_elements(s.sections) sec, jsonb_array_elements(sec->'lines') l
     where l->>'id' = p->>'pick'
     limit 1;
    if ln is null then
      raise exception 'that pick is no longer in this stack' using errcode = 'P0002';
    end if;
    select coalesce(nullif(split_part(btrim(pr.name), ' ', 1), ''), pr.handle) into author
      from public.profiles pr where pr.id = s.author_id;
    select * into item from public.bucket_items where owner_id = uid and pick_id = (p->>'pick')::uuid for update;
    if item.id is not null and item.bucket_id = p_bucket then
      kept := kept + 1;
      continue;
    end if;
    if item.id is not null then
      update public.bucket_items set bucket_id = p_bucket, stack_id = s.id,
             position = (select coalesce(max(position), 0) + 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket)
       where id = item.id;
      moved := moved + 1;
    else
      insert into public.bucket_items (owner_id, bucket_id, stack_id, pick_id, copy, position)
      values (uid, p_bucket, s.id, (p->>'pick')::uuid,
              jsonb_build_object(
                'heading', coalesce(ln->>'text', ''),
                'note', nullif(ln->>'note', ''),
                'tags', coalesce(ln->'tags', '[]'::jsonb),
                'link', coalesce(nullif(ln->>'link', ''), ln->'links'->0->>'url'),
                'stack_title', s.title,
                'author', author),
              (select coalesce(max(position), 0) + 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket));
      added := added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'moved', moved, 'kept', kept);
end $$;

create or replace function private.bucket_item_state(i public.bucket_items)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s public.stacks;
begin
  select * into s from public.stacks where id = i.stack_id;
  -- Only an explicit yes counts: can_open_stack is null, not false, for someone signed out on a Private Stack.
  if s.id is null or s.status <> 'published' or public.can_open_stack(s) is not true then
    return 'unavailable';
  end if;
  if exists (select 1 from jsonb_array_elements(s.sections) sec, jsonb_array_elements(sec->'lines') l where l->>'id' = i.pick_id::text) then
    return 'ok';
  end if;
  return 'removed';
end $$;

create or replace function public.bucket_page(p_handle text, p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid   uuid := auth.uid();
  o     public.profiles;
  b     public.buckets;
  mine  boolean;
  items jsonb;
begin
  select * into o from public.profiles where lower(handle) = lower(btrim(p_handle, '@ '));
  if o.id is null then
    return null;
  end if;
  mine := uid is not null and uid = o.id;
  if p_slug = 'unsorted' then
    if not mine then
      return null;
    end if;
  else
    select * into b from public.buckets where owner_id = o.id and slug = p_slug;
    if b.id is null or (not mine and (b.visibility = 'private' or public.is_blocked_with(o.id) is not false)) then
      return null;
    end if;
  end if;
  select coalesce(jsonb_agg(x order by (x->>'done_at') is not null, (x->>'position')::int), '[]'::jsonb) into items
    from (
      select case when mine or st.state <> 'unavailable' then
               jsonb_build_object(
                 'id', i.id, 'pick_id', i.pick_id, 'done_at', i.done_at, 'position', i.position, 'state', st.state,
                 'heading', i.copy->>'heading', 'note', i.copy->>'note', 'tags', i.copy->'tags', 'link', i.copy->>'link',
                 'stack_title', i.copy->>'stack_title', 'author', i.copy->>'author',
                 'stack_id', case when st.state <> 'unavailable' then i.stack_id end,
                 'stack_path', case when st.state <> 'unavailable' then
                   (select '/' || pr.handle || '/' || s.slug from public.stacks s join public.profiles pr on pr.id = s.author_id where s.id = i.stack_id)
                 end)
             else
               jsonb_build_object('id', i.id, 'done_at', i.done_at, 'position', i.position, 'state', st.state,
                                  'heading', i.copy->>'heading')
             end as x
        from public.bucket_items i
        cross join lateral (select private.bucket_item_state(i) as state) st
       where i.owner_id = o.id and i.bucket_id is not distinct from b.id
    ) q;
  return jsonb_build_object(
    'bucket', case when p_slug = 'unsorted' then
                jsonb_build_object('id', null, 'name', 'Unsorted', 'emoji', '🗂️', 'color', null, 'visibility', 'private', 'slug', 'unsorted', 'unsorted', true)
              else
                jsonb_build_object('id', b.id, 'name', b.name, 'emoji', b.emoji, 'color', b.color, 'visibility', b.visibility, 'slug', b.slug, 'unsorted', false, 'created_at', b.created_at)
              end,
    'owner', jsonb_build_object('id', o.id, 'handle', o.handle, 'name', o.name),
    'mine', mine,
    'items', items);
end $$;

notify pgrst, 'reload schema';

commit;

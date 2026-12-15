-- Bucket tools (docs/bucket-tools-spec.md › 11; Javonie, Dec 15). All additive; every write stays in an owner-checked
-- security definer function that takes the owner from the session.
--
-- 1. A pick can be in several of your buckets: one copy per bucket (Unsorted counts as a bucket of its own), each with
--    its own done state, place and edits. add_bucket_picks adds a copy to the target and never moves one out of
--    another bucket; a pick already in the target is "kept".
-- 2. Typed items (kind 'note'): a heading only, no pick or Stack. add_bucket_note puts one at the top of To do, or
--    right after a given item (Return adds the next line).
-- 3. update_bucket_item edits your copy's heading and note, never the Stack.
-- 4. move_bucket_items moves items to another of your buckets (or Unsorted), at its end, in the order given; a pick
--    already there is just taken out of the source.
-- 5. "Show where picks came from": buckets.show_sources (off by default); Unsorted's on the profile. set through
--    set_bucket_show_sources; bucket_page returns it, and each item's kind.
-- 6. A bucket opens from its link for anyone (not blocked), though every bucket is private and none is listed.
-- 7. delete_bucket still moves the bucket's items to Unsorted; a pick already in Unsorted is not doubled.
--
-- Rollback: rollbacks/20261223000000_bucket_tools.down.sql (only while no pick is in two buckets and no typed item
-- exists). Release: database first; the app tolerates the migration not being applied yet.

begin;

-- 1 · several buckets per pick
alter table public.bucket_items drop constraint if exists bucket_items_pick_once;
create unique index if not exists bucket_items_pick_per_bucket
  on public.bucket_items (owner_id, coalesce(bucket_id, '00000000-0000-0000-0000-000000000000'::uuid), pick_id)
  where pick_id is not null;
create index if not exists bucket_items_pick on public.bucket_items (owner_id, pick_id);

-- 2 · typed items
alter table public.bucket_items alter column pick_id drop not null;
alter table public.bucket_items add column if not exists kind text not null default 'pick';
alter table public.bucket_items drop constraint if exists bucket_items_kind;
alter table public.bucket_items add constraint bucket_items_kind
  check ((kind = 'pick' and pick_id is not null) or (kind = 'note' and pick_id is null and stack_id is null));

-- 5 · the sources switch
alter table public.buckets add column if not exists show_sources boolean not null default false;
alter table public.profiles add column if not exists unsorted_show_sources boolean not null default false;

-- The owner's bucket (locked), or Unsorted (null); raises for anyone else's.
create or replace function private.own_bucket(p_owner uuid, p_bucket uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_bucket is null then
    return;
  end if;
  perform 1 from public.buckets where id = p_bucket and owner_id = p_owner for update;
  if not found then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
end $$;

-- 1 · add picks: a copy in the target bucket; never moved out of another. Returns {"added", "moved" (always 0),
-- "kept"}, the same shape as before.
create or replace function public.add_bucket_picks(p_bucket uuid, p_picks jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.bucket_owner();
  p      jsonb;
  s      public.stacks;
  ln     jsonb;
  author text;
  added  int := 0;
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
    if exists (select 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket and pick_id = (p->>'pick')::uuid) then
      kept := kept + 1;
      continue;
    end if;
    select coalesce(nullif(split_part(btrim(pr.name), ' ', 1), ''), pr.handle) into author
      from public.profiles pr where pr.id = s.author_id;
    insert into public.bucket_items (owner_id, bucket_id, stack_id, pick_id, kind, copy, position)
    values (uid, p_bucket, s.id, (p->>'pick')::uuid, 'pick',
            jsonb_build_object(
              'heading', coalesce(ln->>'text', ''),
              'note', nullif(ln->>'note', ''),
              'tags', coalesce(ln->'tags', '[]'::jsonb),
              'link', coalesce(nullif(ln->>'link', ''), ln->'links'->0->>'url'),
              'stack_title', s.title,
              'author', author),
            (select coalesce(max(position), 0) + 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket));
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'moved', 0, 'kept', kept);
end $$;

-- 2 · a typed item (heading 1–200) at the top of To do, or right after p_after (an item in the same bucket). Returns
-- the new item's id.
create or replace function public.add_bucket_note(p_bucket uuid, p_heading text, p_after uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := private.bucket_owner();
  h    text := btrim(coalesce(p_heading, ''));
  pos  int;
  id_  uuid;
begin
  if char_length(h) not between 1 and 200 then
    raise exception 'a heading of 1 to 200 characters' using errcode = '22023';
  end if;
  perform private.own_bucket(uid, p_bucket);
  if p_after is not null then
    select position + 1 into pos from public.bucket_items
     where id = p_after and owner_id = uid and bucket_id is not distinct from p_bucket;
    if pos is null then
      raise exception 'no such item' using errcode = 'P0002';
    end if;
    update public.bucket_items set position = position + 1
     where owner_id = uid and bucket_id is not distinct from p_bucket and position >= pos;
  else
    select coalesce(min(position), 1) - 1 into pos from public.bucket_items
     where owner_id = uid and bucket_id is not distinct from p_bucket;
  end if;
  insert into public.bucket_items (owner_id, bucket_id, stack_id, pick_id, kind, copy, position)
  values (uid, p_bucket, null, null, 'note',
          jsonb_build_object('heading', h, 'note', null, 'tags', '[]'::jsonb, 'link', null, 'stack_title', null, 'author', null),
          pos)
  returning id into id_;
  return id_;
end $$;

-- 3 · edit your copy: heading 1–200, note up to 500 (empty: none).
create or replace function public.update_bucket_item(p_item uuid, p_heading text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  h   text := btrim(coalesce(p_heading, ''));
  n   text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if char_length(h) not between 1 and 200 then
    raise exception 'a heading of 1 to 200 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(n, '')) > 500 then
    raise exception 'a note of up to 500 characters' using errcode = '22023';
  end if;
  update public.bucket_items set copy = copy || jsonb_build_object('heading', h, 'note', n)
   where id = p_item and owner_id = uid;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
end $$;

-- 4 · move items to the end of another bucket (null: Unsorted), in the order given. Items already there stay; a pick
-- the target already has is just taken out of its source. Returns how many left their bucket.
create or replace function public.move_bucket_items(p_items uuid[], p_bucket uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := private.bucket_owner();
  it   public.bucket_items;
  n    int := 0;
begin
  if coalesce(cardinality(p_items), 0) not between 1 and 500 then
    raise exception 'between 1 and 500 items' using errcode = '22023';
  end if;
  perform private.own_bucket(uid, p_bucket);
  for it in
    select i.* from unnest(p_items) with ordinality as o(id, k)
      join public.bucket_items i on i.id = o.id and i.owner_id = uid
     order by o.k
  loop
    if it.bucket_id is not distinct from p_bucket then
      continue;
    end if;
    if it.pick_id is not null and exists (
         select 1 from public.bucket_items
          where owner_id = uid and bucket_id is not distinct from p_bucket and pick_id = it.pick_id) then
      delete from public.bucket_items where id = it.id;
    else
      update public.bucket_items set bucket_id = p_bucket,
             position = (select coalesce(max(position), 0) + 1 from public.bucket_items
                          where owner_id = uid and bucket_id is not distinct from p_bucket)
       where id = it.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 5 · the sources switch, per bucket (null: Unsorted, kept on the profile).
create or replace function public.set_bucket_show_sources(p_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.bucket_owner();
begin
  if p_on is null then
    raise exception 'on or off' using errcode = '22023';
  end if;
  if p_id is null then
    update public.profiles set unsorted_show_sources = p_on where id = uid;
    return;
  end if;
  update public.buckets set show_sources = p_on, updated_at = now() where id = p_id and owner_id = uid;
  if not found then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
end $$;

-- 6 · deleting a bucket moves its items to Unsorted, after any there, keeping done; a pick Unsorted already has is
-- dropped instead of doubled. Returns how many moved.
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
  delete from public.bucket_items i
   where i.owner_id = uid and i.bucket_id = p_id and i.pick_id is not null
     and exists (select 1 from public.bucket_items u where u.owner_id = uid and u.bucket_id is null and u.pick_id = i.pick_id);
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

-- Typed items are always 'ok' (nothing to check against a Stack).
create or replace function private.bucket_item_state(i public.bucket_items)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s public.stacks;
begin
  if i.kind = 'note' then
    return 'ok';
  end if;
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

-- bucket_page as before, plus each item's kind and the bucket's show_sources (the owner's own setting; false for
-- anyone else). Every bucket is private (never listed on a profile) but opens from its link like Invite Only (Javonie,
-- Dec 15): anyone with the address can read it, except between people who block each other. Unsorted stays the
-- owner's only.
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
    if b.id is null or (not mine and public.is_blocked_with(o.id) is not false) then
      return null;
    end if;
  end if;
  select coalesce(jsonb_agg(x order by (x->>'done_at') is not null, (x->>'position')::int), '[]'::jsonb) into items
    from (
      select case when mine or st.state <> 'unavailable' then
               jsonb_build_object(
                 'id', i.id, 'pick_id', i.pick_id, 'kind', i.kind, 'done_at', i.done_at, 'position', i.position, 'state', st.state,
                 'heading', i.copy->>'heading', 'note', i.copy->>'note', 'tags', i.copy->'tags', 'link', i.copy->>'link',
                 'stack_title', i.copy->>'stack_title', 'author', i.copy->>'author',
                 'stack_id', case when st.state <> 'unavailable' then i.stack_id end,
                 'stack_path', case when st.state <> 'unavailable' and i.stack_id is not null then
                   (select '/' || pr.handle || '/' || s.slug from public.stacks s join public.profiles pr on pr.id = s.author_id where s.id = i.stack_id)
                 end)
             else
               jsonb_build_object('id', i.id, 'kind', i.kind, 'done_at', i.done_at, 'position', i.position, 'state', st.state,
                                  'heading', i.copy->>'heading')
             end as x
        from public.bucket_items i
        cross join lateral (select private.bucket_item_state(i) as state) st
       where i.owner_id = o.id and i.bucket_id is not distinct from b.id
    ) q;
  return jsonb_build_object(
    'bucket', case when p_slug = 'unsorted' then
                jsonb_build_object('id', null, 'name', 'Unsorted', 'emoji', '🗂️', 'color', null, 'visibility', 'private', 'slug', 'unsorted', 'unsorted', true,
                                   'show_sources', mine and o.unsorted_show_sources)
              else
                jsonb_build_object('id', b.id, 'name', b.name, 'emoji', b.emoji, 'color', b.color, 'visibility', b.visibility, 'slug', b.slug, 'unsorted', false, 'created_at', b.created_at,
                                   'show_sources', mine and b.show_sources)
              end,
    'owner', jsonb_build_object('id', o.id, 'handle', o.handle, 'name', o.name),
    'mine', mine,
    'items', items);
end $$;

revoke execute on function private.own_bucket(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.add_bucket_note(uuid, text, uuid), public.update_bucket_item(uuid, text, text),
  public.move_bucket_items(uuid[], uuid), public.set_bucket_show_sources(uuid, boolean) from public, anon;
grant execute on function public.add_bucket_note(uuid, text, uuid), public.update_bucket_item(uuid, text, text),
  public.move_bucket_items(uuid[], uuid), public.set_bucket_show_sources(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;

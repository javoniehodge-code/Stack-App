-- Buckets (party-mode-build-plan.md › Phase 4, back Dec 4; checks BD-1 to BD-10).
--
-- public.buckets: a person's buckets: name (1–40), emoji, one of the 6 Stack theme colours, who can see it (public,
-- unlisted = "Invite Only" on screen, private; private by default) and a slug from the name, unique per owner, set
-- when it's created and kept on renames (never `unsorted`, the address of the built-in Unsorted bucket).
--
-- public.bucket_items: the owner's picks: the pick's stable id and its Stack, a copy taken when it's added (heading,
-- note, tags, first link, Stack title, author's first name), when it was done (or null: to do) and its place. A pick
-- is in at most one of the owner's buckets; adding it again moves it. bucket_id null is Unsorted (no row of its own;
-- deleting a bucket moves its items there). A deleted Stack leaves its items (stack_id null), shown from their copy.
--
-- Every permission check needs an explicit yes (`is true` / `is false`), never `not …`: can_open_stack is null, not
-- false, for someone signed out on a Private Stack, and a null `not` would let them through.
--
-- Reading: bucket rows are the owner's, plus anyone's Public and Invite Only ones (not between people who block each
-- other); items are readable directly only by their owner. Everyone else sees a bucket's items through bucket_page,
-- which never shows anything of a Stack the viewer can't open (only the pick's heading). bucket_tiles gives the tiles
-- with their counts (the owner: all, with Unsorted when it has items; anyone else: Public ones).
--
-- Writing: only through the functions below, which take the owner from the session; no direct writes for anyone.
-- Each holds a lock on the owner's profile row until it commits, so places and the one-bucket-per-pick rule hold under
-- concurrent changes.
--
-- Additive and re-runnable. Rollback: rollbacks/20261213000000_buckets.down.sql. Release: database first.

begin;

create table if not exists public.buckets (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  name       text not null,
  emoji      text not null,
  color      text not null,
  visibility text not null default 'private',
  slug       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buckets_name check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint buckets_emoji check (char_length(emoji) between 1 and 16),
  constraint buckets_color check (color in ('oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)',
                                            'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)')),
  constraint buckets_visibility check (visibility in ('public', 'unlisted', 'private')),
  constraint buckets_slug check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and slug <> 'unsorted'),
  constraint buckets_owner_slug unique (owner_id, slug)
);
create index if not exists buckets_owner_created on public.buckets (owner_id, created_at desc);

create table if not exists public.bucket_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  bucket_id  uuid references public.buckets (id) on delete set null,
  stack_id   uuid references public.stacks (id) on delete set null,
  pick_id    uuid not null,
  copy       jsonb not null,
  done_at    timestamptz,
  position   integer not null,
  created_at timestamptz not null default now(),
  constraint bucket_items_pick_once unique (owner_id, pick_id)
);
create index if not exists bucket_items_place on public.bucket_items (owner_id, bucket_id, position);
create index if not exists bucket_items_stack on public.bucket_items (owner_id, stack_id);

alter table public.buckets enable row level security;
drop policy if exists "buckets: your own, and public or invite only ones" on public.buckets;
create policy "buckets: your own, and public or invite only ones" on public.buckets
  for select using (owner_id = auth.uid() or (visibility <> 'private' and public.is_blocked_with(owner_id) is false));
revoke all on public.buckets from public, anon, authenticated;
grant select on public.buckets to anon, authenticated;

alter table public.bucket_items enable row level security;
drop policy if exists "bucket items: your own" on public.bucket_items;
create policy "bucket items: your own" on public.bucket_items for select using (owner_id = auth.uid());
revoke all on public.bucket_items from public, anon, authenticated;
grant select on public.bucket_items to authenticated;

-- The signed-in person, holding their profile row until the change commits (one change at a time per owner).
create or replace function private.bucket_owner()
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  perform 1 from public.profiles where id = uid for update;
  if not found then
    raise exception 'no profile' using errcode = '42501';
  end if;
  return uid;
end $$;

-- The next free slug for this owner's bucket name: the Stack slug rules, then -2, -3, …; never `unsorted`.
create or replace function private.bucket_slug(p_owner uuid, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  base text := public.stack_slug(p_name);
  s    text;
  n    int := 1;
begin
  if base = 'stack' and public.stack_slug(p_name || 'x') = 'x' then
    base := 'bucket';
  end if;
  if base = 'unsorted' then
    base := 'unsorted-bucket';
  end if;
  s := base;
  while exists (select 1 from public.buckets where owner_id = p_owner and slug = s) loop
    n := n + 1;
    s := left(base, 56) || '-' || n;
  end loop;
  return s;
end $$;

-- The checks shared by create and update; returns the trimmed name.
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

-- New bucket (BD-1): private unless said otherwise.
create or replace function public.create_bucket(p_name text, p_emoji text, p_color text, p_visibility text default 'private')
returns public.buckets language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.bucket_owner();
  v_name text := private.bucket_fields(p_name, p_emoji, p_color, coalesce(p_visibility, 'private'));
  b      public.buckets;
begin
  insert into public.buckets (owner_id, name, emoji, color, visibility, slug)
  values (uid, v_name, p_emoji, p_color, coalesce(p_visibility, 'private'), private.bucket_slug(uid, v_name))
  returning * into b;
  return b;
end $$;

-- Edit a bucket (BD-1): name, emoji, colour, who can see it; the slug stays.
create or replace function public.update_bucket(p_id uuid, p_name text, p_emoji text, p_color text, p_visibility text)
returns public.buckets language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := private.bucket_owner();
  v_name text := private.bucket_fields(p_name, p_emoji, p_color, p_visibility);
  b      public.buckets;
begin
  update public.buckets set name = v_name, emoji = p_emoji, color = p_color, visibility = p_visibility, updated_at = now()
   where id = p_id and owner_id = uid
  returning * into b;
  if b.id is null then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  return b;
end $$;

-- Delete a bucket (BD-6): its items move to Unsorted, after any already there, keeping whether they're done. Returns
-- how many moved.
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

-- Add picks to a bucket (BD-4). p_picks: [{"stack": <id>, "pick": <id>}, …], 1 to 100. Only picks of published Stacks
-- the person can open, that the Stack still has; the copy is taken here, from the Stack as it is. A pick already in
-- another bucket (or Unsorted) moves, keeping its copy and whether it's done; one already in this bucket stays.
-- New and moved items go to the end, in the order given. Returns {"added": n, "moved": n, "kept": n}.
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

-- Done or to do (BD-5). Returns when it was done (null: to do).
create or replace function public.set_bucket_item_done(p_item uuid, p_done boolean)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  t   timestamptz;
  ok  boolean;
begin
  update public.bucket_items set done_at = case when p_done then coalesce(done_at, now()) end
   where id = p_item and owner_id = uid
  returning done_at, true into t, ok;
  if ok is null then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  return t;
end $$;

-- Remove items (BD-5): yours only; returns how many went.
create or replace function public.remove_bucket_items(p_items uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  n   int;
begin
  delete from public.bucket_items where owner_id = uid and id = any(coalesce(p_items, '{}'));
  get diagnostics n = row_count;
  return n;
end $$;

-- A bucket's new order (BD-5): exactly its items, each once, in the order they should show (null: Unsorted).
create or replace function public.set_bucket_order(p_bucket uuid, p_items uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  n   int;
begin
  if p_bucket is not null and not exists (select 1 from public.buckets where id = p_bucket and owner_id = uid) then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  select count(*) into n from public.bucket_items where owner_id = uid and bucket_id is not distinct from p_bucket;
  if coalesce(cardinality(p_items), 0) <> n
     or (select count(distinct x) from unnest(p_items) x) <> n
     or exists (select 1 from unnest(p_items) x
                 where not exists (select 1 from public.bucket_items i
                                    where i.id = x and i.owner_id = uid and i.bucket_id is not distinct from p_bucket)) then
    raise exception 'the order must list exactly this bucket''s items' using errcode = '22023';
  end if;
  update public.bucket_items i set position = o.n
    from unnest(p_items) with ordinality as o(id, n)
   where i.id = o.id and i.owner_id = uid;
end $$;

-- Whether an item's pick can be shown with its Stack, for the person asking: ok (the Stack is there, they can open it,
-- and the pick is still in it), removed (the Stack is there and open to them, the pick isn't), unavailable (deleted
-- or not open to them).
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

-- A bucket's page (BD-8), by its owner's handle and its slug (`unsorted`: the owner's Unsorted). Null when there's no
-- such bucket or the person asking may not see it. Items: to do first, then done, each by place. The owner gets each
-- item's whole copy; anyone else, for an item whose Stack they can't open, only the pick's heading.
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

-- The tiles (BD-9): the owner gets every bucket, newest first, then Unsorted when it has items; anyone else gets the
-- owner's Public buckets (none if they block each other). Each with how many are left (to do) and done.
create or replace function public.bucket_tiles(p_owner uuid)
returns table (id uuid, name text, emoji text, color text, visibility text, slug text, created_at timestamptz, left_count int, done_count int, unsorted boolean)
language sql stable security definer set search_path = '' as $$
  with mine as (select auth.uid() is not null and auth.uid() = p_owner as yes)
  select b.id, b.name, b.emoji, b.color, b.visibility, b.slug, b.created_at,
         (select count(*) from public.bucket_items i where i.bucket_id = b.id and i.done_at is null)::int as left_count,
         (select count(*) from public.bucket_items i where i.bucket_id = b.id and i.done_at is not null)::int as done_count,
         false as unsorted
    from public.buckets b, mine
   where b.owner_id = p_owner
     and (mine.yes or (b.visibility = 'public' and public.is_blocked_with(p_owner) is false))
  union all
  select null::uuid, 'Unsorted', '🗂️', null, 'private', 'unsorted', null::timestamptz,
         count(*) filter (where i.done_at is null)::int, count(*) filter (where i.done_at is not null)::int, true
    from public.bucket_items i, mine
   where mine.yes and i.owner_id = p_owner and i.bucket_id is null
  having count(*) > 0
  order by unsorted, created_at desc nulls last
$$;

revoke execute on function private.bucket_owner(), private.bucket_slug(uuid, text), private.bucket_fields(text, text, text, text),
  private.bucket_item_state(public.bucket_items) from public, anon, authenticated;
revoke execute on function public.create_bucket(text, text, text, text), public.update_bucket(uuid, text, text, text, text),
  public.delete_bucket(uuid), public.add_bucket_picks(uuid, jsonb), public.set_bucket_item_done(uuid, boolean),
  public.remove_bucket_items(uuid[]), public.set_bucket_order(uuid, uuid[]) from public, anon;
grant execute on function public.create_bucket(text, text, text, text), public.update_bucket(uuid, text, text, text, text),
  public.delete_bucket(uuid), public.add_bucket_picks(uuid, jsonb), public.set_bucket_item_done(uuid, boolean),
  public.remove_bucket_items(uuid[]), public.set_bucket_order(uuid, uuid[]) to authenticated;
revoke execute on function public.bucket_page(text, text), public.bucket_tiles(uuid) from public;
grant execute on function public.bucket_page(text, text), public.bucket_tiles(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

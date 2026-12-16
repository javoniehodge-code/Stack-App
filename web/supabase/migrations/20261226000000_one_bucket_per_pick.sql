-- One bucket per pick (Javonie, Dec 16): saving a pick that's in another bucket moves it there (keeping its done
-- state) instead of making a second copy. The answer adds "back": [{id, from, done}] for each moved copy, so Undo can
-- put it back. Picks an older save left in several buckets stay as they are until saved again. Same signature and
-- grants; only add_bucket_picks changes.
--
-- Rollback: rollbacks/20261226000000_one_bucket_per_pick.down.sql (puts back the 20261225000000 version).

begin;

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
  moved  int := 0;
  made   uuid;
  ids    jsonb := '[]'::jsonb;
  back   jsonb := '[]'::jsonb;
  item   public.bucket_items;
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
    -- One bucket per pick (Javonie, Dec 16): saves of the same pick wait for each other.
    perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || (p->>'pick'), 0));
    -- A copy this bucket already has (saved from another tab or device too) is kept as it is, and not in ids.
    if exists (select 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket and pick_id = (p->>'pick')::uuid) then
      kept := kept + 1;
      continue;
    end if;
    -- A copy in another bucket moves here (the newest, if an older save left more than one), keeping its done state;
    -- "moved" says where it was, for Undo.
    select * into item from public.bucket_items
     where owner_id = uid and pick_id = (p->>'pick')::uuid and bucket_id is distinct from p_bucket
     order by created_at desc limit 1 for update;
    if item.id is not null then
      update public.bucket_items set bucket_id = p_bucket,
             position = (select coalesce(max(position), 0) + 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket)
       where id = item.id;
      back := back || jsonb_build_object('id', item.id, 'from', item.bucket_id, 'done', item.done_at is not null);
      moved := moved + 1;
      continue;
    end if;
    made := null;
    insert into public.bucket_items (owner_id, bucket_id, stack_id, pick_id, kind, copy, position)
    values (uid, p_bucket, s.id, (p->>'pick')::uuid, 'pick',
            jsonb_build_object(
              'heading', coalesce(ln->>'text', ''),
              'note', nullif(ln->>'note', ''),
              'tags', coalesce(ln->'tags', '[]'::jsonb),
              'link', coalesce(nullif(ln->>'link', ''), ln->'links'->0->>'url'),
              'stack_title', s.title,
              'author', author),
            (select coalesce(max(position), 0) + 1 from public.bucket_items where owner_id = uid and bucket_id = p_bucket))
    on conflict do nothing
    returning id into made;
    if made is null then
      kept := kept + 1;
      continue;
    end if;
    ids := ids || to_jsonb(made);
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'moved', moved, 'kept', kept, 'ids', ids, 'back', back);
end $$;

notify pgrst, 'reload schema';

commit;

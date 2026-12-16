-- Puts back add_bucket_picks as 20261223000000_bucket_tools made it (no ids in its answer).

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

notify pgrst, 'reload schema';

commit;

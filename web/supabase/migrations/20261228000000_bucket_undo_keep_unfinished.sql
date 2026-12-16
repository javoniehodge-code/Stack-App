-- undo_bucket_save kept null done_at as now(): least(null, now()) is now() in Postgres, so Undo of a save that moved an
-- unfinished item marked it done today (Javonie, Dec 16). Now a null done time stays null. Only undo_bucket_save changes.
--
-- Rollback: rollbacks/20261228000000_bucket_undo_keep_unfinished.down.sql (puts back the 20261227000000 version).

begin;

-- Undo of a save (Stack page toast): the copies it made are removed, and the ones it moved go back to the bucket and
-- place they left with their done time exactly as it was. Owner only: someone else's items, or a bucket that isn't
-- yours, are skipped; so is an item whose old bucket has that pick again (saved since). Returns how
-- many items it changed.
create or replace function public.undo_bucket_save(p_made uuid[], p_back jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := private.bucket_owner();
  b    jsonb;
  it   public.bucket_items;
  dest uuid;
  n    int := 0;
  k    int;
begin
  if coalesce(cardinality(p_made), 0) > 500 or jsonb_typeof(coalesce(p_back, '[]')) <> 'array' or jsonb_array_length(coalesce(p_back, '[]')) > 500 then
    raise exception 'too many items' using errcode = '22023';
  end if;
  if cardinality(p_made) > 0 then
    delete from public.bucket_items where owner_id = uid and id = any (p_made);
    get diagnostics k = row_count;
    n := n + k;
  end if;
  for b in select value from jsonb_array_elements(coalesce(p_back, '[]')) loop
    select * into it from public.bucket_items where id = (b->>'id')::uuid and owner_id = uid for update;
    continue when it.id is null;
    dest := nullif(b->>'from', '')::uuid;
    -- Your own bucket (or Unsorted) only.
    continue when dest is not null and not exists (select 1 from public.buckets where id = dest and owner_id = uid);
    -- The old bucket has this pick again (saved since): leave both as they are.
    continue when it.pick_id is not null and exists (select 1 from public.bucket_items
      where owner_id = uid and bucket_id is not distinct from dest and pick_id = it.pick_id and id <> it.id);
    update public.bucket_items
       set bucket_id = dest,
           position = coalesce((b->>'position')::int, position),
           -- An unfinished item stays unfinished (least() would turn its null into now()); a done time is kept, but
           -- never later than now.
           done_at = case when b->>'done_at' is null then null else least((b->>'done_at')::timestamptz, now()) end
     where id = it.id;
    n := n + 1;
  end loop;
  return n;
end $$;

notify pgrst, 'reload schema';

commit;

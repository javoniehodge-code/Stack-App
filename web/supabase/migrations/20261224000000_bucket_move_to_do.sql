-- A moved item lands in the target's To do (bucket tools § 2, Move; Javonie, Dec 15): move_bucket_items now clears
-- done_at as it moves an item. A pick the target already has is still just taken out of the source, and the target's
-- copy keeps its own done state. Only move_bucket_items changes (20261223000000_bucket_tools stays as applied).
--
-- Rollback: rollbacks/20261224000000_bucket_move_to_do.down.sql (puts back the version that kept done_at).

begin;

-- Moves items to the end of another bucket (null: Unsorted), in the order given, into its To do. Items already there
-- stay; a pick the target already has is just taken out of its source (the target's copy is untouched). Returns how
-- many left their bucket.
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
      update public.bucket_items set bucket_id = p_bucket, done_at = null,
             position = (select coalesce(max(position), 0) + 1 from public.bucket_items
                          where owner_id = uid and bucket_id is not distinct from p_bucket)
       where id = it.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

notify pgrst, 'reload schema';

commit;

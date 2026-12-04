-- Rollback for 20261213000000_buckets.sql: removes buckets, their items and their functions. This deletes every
-- bucket and bucket item, so run it only before anyone has made one (or after a copy). Re-runnable.

begin;

drop function if exists public.bucket_tiles(uuid);
drop function if exists public.bucket_page(text, text);
drop function if exists private.bucket_item_state(public.bucket_items);
drop function if exists public.set_bucket_order(uuid, uuid[]);
drop function if exists public.remove_bucket_items(uuid[]);
drop function if exists public.set_bucket_item_done(uuid, boolean);
drop function if exists public.add_bucket_picks(uuid, jsonb);
drop function if exists public.delete_bucket(uuid);
drop function if exists public.update_bucket(uuid, text, text, text, text);
drop function if exists public.create_bucket(text, text, text, text);
drop function if exists private.bucket_fields(text, text, text, text);
drop function if exists private.bucket_slug(uuid, text);
drop function if exists private.bucket_owner();
drop table if exists public.bucket_items;
drop table if exists public.buckets;

notify pgrst, 'reload schema';

commit;

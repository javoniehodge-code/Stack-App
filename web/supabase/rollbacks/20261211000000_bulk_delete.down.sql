-- Rollback of migrations/20261211000000_bulk_delete.sql. Roll the app back first (it calls delete_stacks/delete_drafts).
-- Removes the two functions, their helpers and the request log. Nothing deleted comes back.

begin;

drop function if exists public.delete_stacks(uuid[], text, uuid);
drop function if exists public.delete_drafts(uuid[], uuid);
drop function if exists private.bulk_delete_ids(uuid[]);
drop function if exists private.bulk_delete_seen(uuid, uuid, text, uuid[]);
drop table if exists private.bulk_deletes;

commit;

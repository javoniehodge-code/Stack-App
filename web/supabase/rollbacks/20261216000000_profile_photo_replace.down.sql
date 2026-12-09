-- Rollback for 20261216000000_profile_photo_replace.sql: the app changes profiles.photo directly again (as in
-- 20261215000000_profile_photo.sql) and the save records go. Re-runnable.

begin;

drop function if exists public.settle_photo_save(uuid);
drop function if exists public.set_profile_photo(uuid, text);
drop table if exists public.photo_saves;
grant update (photo) on public.profiles to authenticated;

commit;

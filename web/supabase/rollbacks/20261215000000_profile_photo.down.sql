-- Rollback for 20261215000000_profile_photo.sql: everyone shows initials again, my_blocks() loses the photo and the
-- bucket's rules go. The `avatars` bucket and any photos in it are left in place (delete them in the Supabase dashboard
-- if they should go too: Storage won't let SQL remove stored files). Re-runnable.

begin;

drop function if exists public.my_blocks();
create function public.my_blocks()
returns table (id uuid, handle text, name text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.handle, p.name, b.created_at
    from blocks b
    join profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

drop policy if exists "avatars: read your own folder" on storage.objects;
drop policy if exists "avatars: add to your own folder" on storage.objects;
drop policy if exists "avatars: replace in your own folder" on storage.objects;
drop policy if exists "avatars: delete from your own folder" on storage.objects;

alter table public.profiles drop constraint if exists profiles_photo_own_folder;
alter table public.profiles drop column if exists photo;

commit;

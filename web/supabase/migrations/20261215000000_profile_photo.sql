-- Profile photos (Task 9c, owner Dec 8). A person's photo is a 400×400 JPEG in the public `avatars` bucket, in their
-- own folder (`{their id}/{a new id}.jpg`, a new name each time, so a change never shows an old copy from a cache).
--
-- * profiles.photo holds that path, or null for initials. It can only point into the person's own folder, and only the
--   person can change it (the "update own profile" policy plus a column grant).
-- * The bucket: anyone can read a photo (it's public on the profile); only its owner can add, replace or delete files,
--   and only in their own folder; JPEG only, up to 1 MB (the crop is far smaller).
-- * my_blocks() also returns each blocked person's photo, for Settings › Blocked accounts.

-- 1. The photo on the profile.
alter table public.profiles add column if not exists photo text;
alter table public.profiles drop constraint if exists profiles_photo_own_folder;
alter table public.profiles add constraint profiles_photo_own_folder check (
  photo is null
  or (photo ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
      and split_part(photo, '/', 1) = id::text)
);
grant update (photo) on public.profiles to authenticated;

-- 2. The bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 3. Only you, in your own folder (reading a public photo needs no policy: the bucket serves it to anyone).
drop policy if exists "avatars: read your own folder" on storage.objects;
drop policy if exists "avatars: add to your own folder" on storage.objects;
drop policy if exists "avatars: replace in your own folder" on storage.objects;
drop policy if exists "avatars: delete from your own folder" on storage.objects;
create policy "avatars: read your own folder" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: add to your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: replace in your own folder" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: delete from your own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. Blocked accounts, with their photos. Replaces the version from blocks.
drop function if exists public.my_blocks();
create function public.my_blocks()
returns table (id uuid, handle text, name text, photo text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.handle, p.name, p.photo, b.created_at
    from blocks b
    join profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

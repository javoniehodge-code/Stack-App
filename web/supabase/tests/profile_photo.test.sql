-- Regression tests for 20261215000000_profile_photo.sql and 20261216000000_profile_photo_replace.sql (Task 9c: PH-8
-- in the database). Run only on a disposable test
-- database that has it applied (never on live), with Supabase Storage's tables. Everything runs in one transaction and
-- is rolled back. Real uploads through the storage service are in e2e/profile-photo.e2e.mjs.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_photo.test.sql

begin;

insert into auth.users (id, email) values
  ('fa0fa0fa-0000-4000-8000-0000000000a1', 'photo.a@stack.test'),
  ('fa0fa0fa-0000-4000-8000-0000000000b1', 'photo.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('fa0fa0fa-0000-4000-8000-0000000000a1', 'photoa', 'Photo A'),
  ('fa0fa0fa-0000-4000-8000-0000000000b1', 'photob', 'Photo B')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;

-- 0. The bucket: public, JPEG only, up to 1 MB.
do $$ begin
  if not exists (select 1 from storage.buckets where id = 'avatars' and public and file_size_limit = 1048576 and allowed_mime_types = array['image/jpeg']) then
    raise exception 'PH-8 failed: the avatars bucket isn''t public, JPEG only, up to 1 MB';
  end if;
end $$;

-- 1. A points their profile at a photo in their own folder (through set_profile_photo, the only way since
-- 20261216000000_profile_photo_replace); not at one in B's, nor anything else; nobody changes the column directly.
set local role authenticated;
select pg_temp.as_user('fa0fa0fa-0000-4000-8000-0000000000a1');
select public.set_profile_photo(gen_random_uuid(), 'fa0fa0fa-0000-4000-8000-0000000000a1/11111111-1111-4111-8111-111111111111.jpg');
do $$ begin
  perform public.set_profile_photo(gen_random_uuid(), 'fa0fa0fa-0000-4000-8000-0000000000b1/11111111-1111-4111-8111-111111111111.jpg');
  raise exception 'PH-8 failed: a profile pointed at someone else''s folder';
exception when check_violation then null;
end $$;
do $$ begin
  perform public.set_profile_photo(gen_random_uuid(), 'https://example.com/x.jpg');
  raise exception 'PH-8 failed: a profile pointed outside the bucket';
exception when check_violation then null;
end $$;
-- Not directly, on your own row or anyone else's.
do $$ begin
  update public.profiles set photo = null where id in ('fa0fa0fa-0000-4000-8000-0000000000a1', 'fa0fa0fa-0000-4000-8000-0000000000b1');
  raise exception 'PH-8 failed: a photo changed without set_profile_photo';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role anon;
do $$ begin
  update public.profiles set photo = null where id = 'fa0fa0fa-0000-4000-8000-0000000000a1';
  raise exception 'PH-8 failed: a signed-out request changed a photo';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.set_profile_photo(gen_random_uuid(), null);
  raise exception 'PH-8 failed: a signed-out request called set_profile_photo';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin
  if (select photo from public.profiles where id = 'fa0fa0fa-0000-4000-8000-0000000000a1') <> 'fa0fa0fa-0000-4000-8000-0000000000a1/11111111-1111-4111-8111-111111111111.jpg' then
    raise exception 'PH-8 failed: A''s own photo wasn''t kept';
  end if;
end $$;

-- 2. Files: A adds in A's folder, not in B's; B can't see, replace or delete A's; signed out can't add. (Deletes are
-- tried as the storage service makes them, with its storage.allow_delete_query flag.)
select set_config('storage.allow_delete_query', 'true', true);
set local role authenticated;
select pg_temp.as_user('fa0fa0fa-0000-4000-8000-0000000000a1');
insert into storage.objects (bucket_id, name, owner_id) values ('avatars', 'fa0fa0fa-0000-4000-8000-0000000000a1/22222222-2222-4222-8222-222222222222.jpg', 'fa0fa0fa-0000-4000-8000-0000000000a1');
do $$ begin
  insert into storage.objects (bucket_id, name, owner_id) values ('avatars', 'fa0fa0fa-0000-4000-8000-0000000000b1/22222222-2222-4222-8222-222222222222.jpg', 'fa0fa0fa-0000-4000-8000-0000000000a1');
  raise exception 'PH-8 failed: A wrote in B''s folder';
exception when insufficient_privilege then null;
end $$;
select pg_temp.as_user('fa0fa0fa-0000-4000-8000-0000000000b1');
do $$ declare n int; begin
  if exists (select 1 from storage.objects where name like 'fa0fa0fa-0000-4000-8000-0000000000a1/%') then
    raise exception 'PH-8 failed: B can list A''s folder';
  end if;
  update storage.objects set name = name where name = 'fa0fa0fa-0000-4000-8000-0000000000a1/22222222-2222-4222-8222-222222222222.jpg';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'PH-8 failed: B replaced A''s photo'; end if;
  delete from storage.objects where name = 'fa0fa0fa-0000-4000-8000-0000000000a1/22222222-2222-4222-8222-222222222222.jpg';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'PH-8 failed: B deleted A''s photo'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('avatars', 'fa0fa0fa-0000-4000-8000-0000000000a1/33333333-3333-4333-8333-333333333333.jpg');
  raise exception 'PH-8 failed: a signed-out request added a file';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from storage.objects where name = 'fa0fa0fa-0000-4000-8000-0000000000a1/22222222-2222-4222-8222-222222222222.jpg') then
    raise exception 'PH-8 failed: A''s file is gone';
  end if;
end $$;

-- 3. my_blocks() brings the blocked person's photo.
insert into public.blocks (blocker_id, blocked_id) values ('fa0fa0fa-0000-4000-8000-0000000000b1', 'fa0fa0fa-0000-4000-8000-0000000000a1');
set local role authenticated;
select pg_temp.as_user('fa0fa0fa-0000-4000-8000-0000000000b1');
do $$ begin
  if (select photo from public.my_blocks() where id = 'fa0fa0fa-0000-4000-8000-0000000000a1') is distinct from 'fa0fa0fa-0000-4000-8000-0000000000a1/11111111-1111-4111-8111-111111111111.jpg' then
    raise exception 'PH-6 failed: Blocked accounts don''t bring the photo';
  end if;
end $$;
reset role;

rollback;
\echo 'profile_photo: all checks passed'

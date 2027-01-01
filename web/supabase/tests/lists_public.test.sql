-- Regression tests for 20270126000000_lists_public.sql (profile tabs pack: public and private lists, bulk Select).
-- Run only on a disposable test database that has it applied (never on live). One transaction, rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/lists_public.test.sql

begin;

insert into auth.users (id, email) values
  ('1b1b1b1b-0000-4000-8000-0000000000a1', 'lists.a@stack.test'),
  ('1b1b1b1b-0000-4000-8000-0000000000b1', 'lists.b@stack.test'),
  ('1b1b1b1b-0000-4000-8000-0000000000c1', 'lists.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('1b1b1b1b-0000-4000-8000-0000000000a1', 'listsa', 'Lists A'),
  ('1b1b1b1b-0000-4000-8000-0000000000b1', 'listsb', 'Lists B'),
  ('1b1b1b1b-0000-4000-8000-0000000000c1', 'listsc', 'Lists C');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true) $$;
grant execute on function pg_temp.as_user(uuid) to anon, authenticated;
create table pg_temp.ids (k text primary key, id uuid);
grant all on pg_temp.ids to anon, authenticated;

-- 1. A new list starts private; the owner makes two lists and an item.
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000a1');
insert into pg_temp.ids select 'trip', (public.create_bucket('Oaxaca trip', (public.theme_emojis())[1], (public.theme_colors())[1])).id;
insert into pg_temp.ids select 'gifts', (public.create_bucket('Gift ideas', (public.theme_emojis())[2], (public.theme_colors())[2])).id;
select public.add_bucket_note((select id from pg_temp.ids where k = 'trip'), 'Monte Albán');
reset role;
do $$ begin
  if exists (select 1 from public.buckets where owner_id = '1b1b1b1b-0000-4000-8000-0000000000a1' and visibility <> 'private') then
    raise exception 'LP-1: new lists should start private';
  end if;
end $$;

-- 2. Invite Only is no longer allowed.
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000a1');
do $$ begin
  perform public.update_bucket((select id from pg_temp.ids where k = 'trip'), 'Oaxaca trip', (public.theme_emojis())[1], (public.theme_colors())[1], 'unlisted');
  raise exception 'LP-2: unlisted should be refused';
exception when sqlstate '22023' then null;
end $$;

-- 3. Someone else can't make A's list public; A can, and it stays public (no trigger turns it back).
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000b1');
do $$ begin
  perform public.set_buckets_visibility(array[(select id from pg_temp.ids where k = 'trip')], 'public');
  raise exception 'LP-3a: another person changed the list';
exception when sqlstate 'P0002' then null;
end $$;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000a1');
do $$ begin
  if public.set_buckets_visibility(array[(select id from pg_temp.ids where k = 'trip')], 'public') <> 1 then
    raise exception 'LP-3b: the owner should make it public';
  end if;
end $$;
reset role;
do $$ begin
  if (select visibility from public.buckets where id = (select id from pg_temp.ids where k = 'trip')) <> 'public' then
    raise exception 'LP-3c: the list should be public';
  end if;
end $$;

-- 4. A visitor and a signed-out reader see only the public list on the profile, with its progress; never the private one.
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000b1');
do $$ begin
  if (select count(*) from public.bucket_tiles('1b1b1b1b-0000-4000-8000-0000000000a1')) <> 1
     or (select name from public.bucket_tiles('1b1b1b1b-0000-4000-8000-0000000000a1')) <> 'Oaxaca trip'
     or (select left_count from public.bucket_tiles('1b1b1b1b-0000-4000-8000-0000000000a1')) <> 1 then
    raise exception 'LP-4a: a visitor should see only the public list, with its count';
  end if;
  if exists (select 1 from public.buckets where id = (select id from pg_temp.ids where k = 'gifts')) then
    raise exception 'LP-4b: a visitor read a private list from the table';
  end if;
  if exists (select 1 from public.bucket_items where owner_id = '1b1b1b1b-0000-4000-8000-0000000000a1') then
    raise exception 'LP-4c: a visitor read list items from the table';
  end if;
end $$;
reset role;
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if (select count(*) from public.bucket_tiles('1b1b1b1b-0000-4000-8000-0000000000a1')) <> 1 then
    raise exception 'LP-4d: signed out should see only the public list';
  end if;
  -- The link still opens the private list (sharing by link works as before).
  if public.bucket_page('listsa', 'gift-ideas') is null then
    raise exception 'LP-4e: a private list''s link should still open';
  end if;
end $$;
reset role;

-- 5. A visitor can't tick items off on a public list.
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000b1');
do $$ begin
  perform public.set_bucket_item_done((select id from public.bucket_items where copy->>'heading' = 'Monte Albán'), true);
  if exists (select 1 from public.bucket_items where done_at is not null) then
    raise exception 'LP-5: a visitor ticked an item';
  end if;
exception when others then null;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.bucket_items where owner_id = '1b1b1b1b-0000-4000-8000-0000000000a1' and done_at is not null) then
    raise exception 'LP-5b: a visitor ticked an item';
  end if;
end $$;

-- 6. Blocked: no lists either way.
insert into public.blocks (blocker_id, blocked_id) values ('1b1b1b1b-0000-4000-8000-0000000000a1', '1b1b1b1b-0000-4000-8000-0000000000c1');
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000c1');
do $$ begin
  if exists (select 1 from public.bucket_tiles('1b1b1b1b-0000-4000-8000-0000000000a1')) then
    raise exception 'LP-6: a blocked person should see no lists';
  end if;
end $$;

-- 7. delete_buckets: all or nothing, owner only.
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000b1');
do $$ begin
  perform public.delete_buckets(array[(select id from pg_temp.ids where k = 'gifts')]);
  raise exception 'LP-7a: another person deleted a list';
exception when sqlstate 'P0002' then null;
end $$;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000a1');
do $$ begin
  if public.delete_buckets(array[(select id from pg_temp.ids where k = 'trip'), (select id from pg_temp.ids where k = 'gifts')]) <> 2 then
    raise exception 'LP-7b: both lists should be deleted';
  end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.buckets where owner_id = '1b1b1b1b-0000-4000-8000-0000000000a1')
     or exists (select 1 from public.bucket_items where owner_id = '1b1b1b1b-0000-4000-8000-0000000000a1') then
    raise exception 'LP-7c: the lists and their items should be gone';
  end if;
end $$;

-- 8. set_stacks_visibility: owner's published Stacks only, all or nothing.
insert into public.stacks (id, author_id, title, style, status, published_at, sections) values
  ('1b1b1b1b-0000-4000-8000-00000000f001', '1b1b1b1b-0000-4000-8000-0000000000a1', 'One', 'numbered', 'published', now(), '[{"label":"","lines":[{"text":"a"}]}]'),
  ('1b1b1b1b-0000-4000-8000-00000000f002', '1b1b1b1b-0000-4000-8000-0000000000a1', 'Two', 'numbered', 'published', now(), '[{"label":"","lines":[{"text":"a"}]}]'),
  ('1b1b1b1b-0000-4000-8000-00000000f003', '1b1b1b1b-0000-4000-8000-0000000000b1', 'Theirs', 'numbered', 'published', now(), '[{"label":"","lines":[{"text":"a"}]}]');
set local role authenticated;
select pg_temp.as_user('1b1b1b1b-0000-4000-8000-0000000000a1');
do $$ begin
  perform public.set_stacks_visibility(array['1b1b1b1b-0000-4000-8000-00000000f001'::uuid, '1b1b1b1b-0000-4000-8000-00000000f003'], 'private');
  raise exception 'LP-8a: someone else''s Stack was accepted';
exception when sqlstate 'P0002' then null;
end $$;
do $$ begin
  if public.set_stacks_visibility(array['1b1b1b1b-0000-4000-8000-00000000f001'::uuid, '1b1b1b1b-0000-4000-8000-00000000f002'], 'private') <> 2 then
    raise exception 'LP-8b: both Stacks should be private';
  end if;
end $$;
reset role;
do $$ begin
  if (select visibility from public.stacks where id = '1b1b1b1b-0000-4000-8000-00000000f003') <> 'public'
     or exists (select 1 from public.stacks where id in ('1b1b1b1b-0000-4000-8000-00000000f001', '1b1b1b1b-0000-4000-8000-00000000f002') and visibility <> 'private') then
    raise exception 'LP-8c: wrong Stacks changed';
  end if;
end $$;

-- 9. Signed out can't call the Select functions.
set local role anon;
do $$ begin
  perform public.set_buckets_visibility('{}', 'public');
  raise exception 'LP-9: anon called set_buckets_visibility';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'lists_public: all passed' as result;
rollback;

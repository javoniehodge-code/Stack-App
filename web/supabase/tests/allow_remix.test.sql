-- Regression tests for 20261208000000_allow_remix.sql (Profile v2, P1b: P1b-5, P1b-6). Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/allow_remix.test.sql

begin;

-- A owns the original; B remixes it.
insert into auth.users (id, email) values
  ('a7a7a7a7-0000-4000-8000-0000000000a1', 'remix.a@stack.test'),
  ('a7a7a7a7-0000-4000-8000-0000000000b1', 'remix.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('a7a7a7a7-0000-4000-8000-0000000000a1', 'remixa', 'Remix A'),
  ('a7a7a7a7-0000-4000-8000-0000000000b1', 'remixb', 'Remix B');
insert into public.stacks (id, author_id, title, sections, status, visibility) values
  ('a7a7a7a7-0000-4000-8000-000000000051', 'a7a7a7a7-0000-4000-8000-0000000000a1', 'Original',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public');

-- 0. Existing and new accounts start with remixing allowed.
do $$ begin
  if (select count(*) from public.profiles where id in ('a7a7a7a7-0000-4000-8000-0000000000a1', 'a7a7a7a7-0000-4000-8000-0000000000b1') and allow_remix) <> 2 then
    raise exception 'P1b-7: allow_remix should default to on';
  end if;
end $$;

create function pg_temp.forks() returns int language sql as $$
  select forks_count from public.stacks where id = 'a7a7a7a7-0000-4000-8000-000000000051' $$;
create function pg_temp.notes() returns bigint language sql as $$
  select count(*) from public.notifications where type = 'fork' and recipient_id = 'a7a7a7a7-0000-4000-8000-0000000000a1' $$;
create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
create function pg_temp.picks() returns jsonb language sql as $$ select '[{"label":"","lines":[{"text":"Mine","format":"num"}]}]'::jsonb $$;
grant execute on function pg_temp.forks(), pg_temp.notes(), pg_temp.as_user(uuid), pg_temp.picks() to authenticated;

-- 1. P1b-6: B and a signed-out request can't change A's setting; A can.
set local role authenticated;
select pg_temp.as_user('a7a7a7a7-0000-4000-8000-0000000000b1');
update public.profiles set allow_remix = false where id = 'a7a7a7a7-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if not (select allow_remix from public.profiles where id = 'a7a7a7a7-0000-4000-8000-0000000000a1') then
    raise exception 'P1b-6 failed: another account turned off A''s remix setting';
  end if;
end $$;
set local role anon;
do $$ begin
  update public.profiles set allow_remix = false where id = 'a7a7a7a7-0000-4000-8000-0000000000a1';
  raise exception 'P1b-6 failed: a signed-out request could update the setting';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
select pg_temp.as_user('a7a7a7a7-0000-4000-8000-0000000000a1');
update public.profiles set allow_remix = false where id = 'a7a7a7a7-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if (select allow_remix from public.profiles where id = 'a7a7a7a7-0000-4000-8000-0000000000a1') then
    raise exception 'P1b-6 failed: A could not turn off their own setting';
  end if;
end $$;

-- 2. P1b-5, off: B's remixes publish without the link, count or notification (publish_draft and save_stack).
set local role authenticated;
select pg_temp.as_user('a7a7a7a7-0000-4000-8000-0000000000b1');
insert into public.drafts (id, content, remixed_from) values ('a7a7a7a7-0000-4000-8000-0000000000d1', '{}', 'a7a7a7a7-0000-4000-8000-000000000051');
select public.publish_draft('a7a7a7a7-0000-4000-8000-0000000000d1', 'Remix one', pg_temp.picks(), null);
select public.save_stack(null, 'Remix two', pg_temp.picks(), null, 'published', 'a7a7a7a7-0000-4000-8000-000000000051');
reset role;
do $$ begin
  if exists (select 1 from public.stacks where author_id = 'a7a7a7a7-0000-4000-8000-0000000000b1' and forked_from_id is not null)
     or (select count(*) from public.stacks where author_id = 'a7a7a7a7-0000-4000-8000-0000000000b1' and status = 'published') <> 2
     or pg_temp.forks() <> 0 or pg_temp.notes() <> 0 then
    raise exception 'P1b-5 failed (off): links %, published %, forks %, notifications %',
      (select count(*) from public.stacks where author_id = 'a7a7a7a7-0000-4000-8000-0000000000b1' and forked_from_id is not null),
      (select count(*) from public.stacks where author_id = 'a7a7a7a7-0000-4000-8000-0000000000b1' and status = 'published'),
      pg_temp.forks(), pg_temp.notes();
  end if;
end $$;

-- 3. P1b-5, on: the same remix is recorded, counted and notified.
update public.profiles set allow_remix = true where id = 'a7a7a7a7-0000-4000-8000-0000000000a1';
set local role authenticated;
select pg_temp.as_user('a7a7a7a7-0000-4000-8000-0000000000b1');
insert into public.drafts (id, content, remixed_from) values ('a7a7a7a7-0000-4000-8000-0000000000d2', '{}', 'a7a7a7a7-0000-4000-8000-000000000051');
select public.publish_draft('a7a7a7a7-0000-4000-8000-0000000000d2', 'Remix three', pg_temp.picks(), null);
reset role;
do $$ begin
  if (select forked_from_id from public.stacks where id = 'a7a7a7a7-0000-4000-8000-0000000000d2') is distinct from 'a7a7a7a7-0000-4000-8000-000000000051'
     or pg_temp.forks() <> 1 or pg_temp.notes() <> 1 then
    raise exception 'P1b-5 failed (on): link %, forks %, notifications %',
      (select forked_from_id from public.stacks where id = 'a7a7a7a7-0000-4000-8000-0000000000d2'), pg_temp.forks(), pg_temp.notes();
  end if;
end $$;

select 'allow_remix ok: P1b-5 (off: no link, count or notification via publish_draft and save_stack; on: recorded, counted, notified) and P1b-6 (only the owner can change it)' as result;

rollback;

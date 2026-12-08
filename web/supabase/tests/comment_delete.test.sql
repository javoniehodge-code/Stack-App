-- Regression tests for 20261214000000_comment_delete.sql (Task 12c-1: CD-3 to CD-8 in the database). Run only on a
-- disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/comment_delete.test.sql
--
-- A owns the Stack; B and C comment on it; D is blocked by A.

begin;

insert into auth.users (id, email) values
  ('c0c0c0c0-0000-4000-8000-0000000000a1', 'cdel.a@stack.test'),
  ('c0c0c0c0-0000-4000-8000-0000000000b1', 'cdel.b@stack.test'),
  ('c0c0c0c0-0000-4000-8000-0000000000c1', 'cdel.c@stack.test'),
  ('c0c0c0c0-0000-4000-8000-0000000000d1', 'cdel.d@stack.test');
insert into public.profiles (id, handle, name) values
  ('c0c0c0c0-0000-4000-8000-0000000000a1', 'cdela', 'Del A'),
  ('c0c0c0c0-0000-4000-8000-0000000000b1', 'cdelb', 'Del B'),
  ('c0c0c0c0-0000-4000-8000-0000000000c1', 'cdelc', 'Del C'),
  ('c0c0c0c0-0000-4000-8000-0000000000d1', 'cdeld', 'Del D')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;
insert into public.stacks (id, author_id, title, sections, status, visibility) values
  ('c0c0c0c0-0000-4000-8000-000000000051', 'c0c0c0c0-0000-4000-8000-0000000000a1', 'Delete test',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public');
insert into public.blocks (blocker_id, blocked_id) values ('c0c0c0c0-0000-4000-8000-0000000000a1', 'c0c0c0c0-0000-4000-8000-0000000000d1');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
create function pg_temp.n() returns int language sql as $$
  select comments_count from public.stacks where id = 'c0c0c0c0-0000-4000-8000-000000000051' $$;
create function pg_temp.notes() returns bigint language sql as $$
  select count(*) from public.notifications where recipient_id = 'c0c0c0c0-0000-4000-8000-0000000000a1' and type = 'comment' $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.n(), pg_temp.notes() to authenticated, anon;

-- 1. CD-8: up to 150 characters, comments and replies alike (a direct insert too); 150 is fine.
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
insert into public.comments (id, stack_id, body) values ('c0c0c0c0-0000-4000-8000-0000000001b1', 'c0c0c0c0-0000-4000-8000-000000000051', repeat('b', 150));
do $$ begin
  insert into public.comments (stack_id, body) values ('c0c0c0c0-0000-4000-8000-000000000051', repeat('x', 151));
  raise exception 'CD-8 failed: a 151-character comment was saved';
exception when sqlstate '22023' then null;
end $$;
do $$ begin
  insert into public.comments (stack_id, body, parent_id) values ('c0c0c0c0-0000-4000-8000-000000000051', repeat('x', 151), 'c0c0c0c0-0000-4000-8000-0000000001b1');
  raise exception 'CD-8 failed: a 151-character reply was saved';
exception when sqlstate '22023' then null;
end $$;
-- C replies to B's comment.
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
insert into public.comments (id, stack_id, body, parent_id) values ('c0c0c0c0-0000-4000-8000-0000000001c1', 'c0c0c0c0-0000-4000-8000-000000000051', 'A reply', 'c0c0c0c0-0000-4000-8000-0000000001b1');
reset role;
do $$ begin
  if pg_temp.n() <> 2 or pg_temp.notes() <> 2 then raise exception 'setup: count %, notifications %', pg_temp.n(), pg_temp.notes(); end if;
end $$;

-- 2. CD-7: D (blocked by A) can't comment on A's Stack.
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000d1');
do $$ begin
  insert into public.comments (stack_id, body) values ('c0c0c0c0-0000-4000-8000-000000000051', 'Blocked');
  raise exception 'CD-7 failed: someone blocked commented';
exception when insufficient_privilege then null;
end $$;

-- 3. CD-6: C can't delete B's comment on A's Stack; nobody deletes directly (not even their own); signed out can't.
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
do $$ begin
  perform public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001b1');
  raise exception 'CD-6 failed: a third account deleted someone else''s comment';
exception when insufficient_privilege then null;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
delete from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001b1';
reset role;
set local role anon;
do $$ begin
  perform public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001b1');
  raise exception 'CD-6 failed: a signed-out request deleted a comment';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001b1') then
    raise exception 'CD-6 failed: the comment was deleted directly';
  end if;
end $$;

-- 4. CD-3, CD-5: B deletes their comment (it has C's reply): it's gone, the count drops, the reply stays pointing at
-- it, and no one can read its text or author. B's Undo puts it back as it was, with no new notification.
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
do $$ begin
  if not public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-3 failed: B could not delete'; end if;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
do $$ begin
  if exists (select 1 from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001b1') then
    raise exception 'CD-5 failed: the deleted comment can still be read';
  end if;
  if (select parent_id from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001c1') <> 'c0c0c0c0-0000-4000-8000-0000000001b1' then
    raise exception 'CD-5 failed: the reply lost its place';
  end if;
  begin
    perform 1 from private.comment_trash;
    raise exception 'CD-5 failed: the trash can be read';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if pg_temp.n() <> 1 then raise exception 'CD-3 failed: count after delete %', pg_temp.n(); end if;
end $$;
-- C can't undo B's delete.
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
do $$ begin
  if public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-6 failed: someone else undid the delete'; end if;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
do $$ begin
  if not public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-3 failed: B could not undo'; end if;
end $$;
reset role;
do $$ declare c record; begin
  select * into c from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001b1';
  if c.id is null or c.body <> repeat('b', 150) or c.author_id <> 'c0c0c0c0-0000-4000-8000-0000000000b1' then
    raise exception 'CD-3 failed: Undo did not put it back as it was';
  end if;
  if pg_temp.n() <> 2 or pg_temp.notes() <> 2 then raise exception 'CD-3 failed: after Undo count %, notifications %', pg_temp.n(), pg_temp.notes(); end if;
  if not exists (select 1 from public.notifications where comment_id = 'c0c0c0c0-0000-4000-8000-0000000001b1') then
    raise exception 'CD-3 failed: the notification lost its comment';
  end if;
  if exists (select 1 from private.comment_trash where comment_id = 'c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-3 failed: Undo left it in the trash'; end if;
end $$;

-- 5. A (the Stack's author) removes B's comment; B can't undo A's removal; A can.
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000a1');
do $$ begin
  if not public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-6 failed: the Stack''s author could not remove'; end if;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
do $$ begin
  if public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-6 failed: B undid A''s removal'; end if;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000a1');
do $$ begin
  if not public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-3 failed: A could not undo'; end if;
end $$;

-- 6. CD-4: after the window, or once forgotten (the app's 5 seconds), Undo can't bring it back.
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
select public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001b1');
select public.forget_deleted_comment('c0c0c0c0-0000-4000-8000-0000000001b1');
do $$ begin
  if public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001b1') then raise exception 'CD-4 failed: Undo after it was forgotten'; end if;
end $$;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
select public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001c1');
reset role;
update private.comment_trash set deleted_at = now() - interval '31 seconds' where comment_id = 'c0c0c0c0-0000-4000-8000-0000000001c1';
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000c1');
do $$ begin
  if public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001c1') then raise exception 'CD-4 failed: Undo after 30 seconds'; end if;
end $$;
reset role;
-- A minute on, its text is cleared at the next delete or Undo by anyone.
update private.comment_trash set deleted_at = now() - interval '61 seconds' where comment_id = 'c0c0c0c0-0000-4000-8000-0000000001c1';
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000a1');
select public.restore_comment('c0c0c0c0-0000-4000-8000-000000000999');
reset role;
do $$ begin
  if exists (select 1 from public.comments where id in ('c0c0c0c0-0000-4000-8000-0000000001b1', 'c0c0c0c0-0000-4000-8000-0000000001c1'))
     or exists (select 1 from private.comment_trash where comment_id in ('c0c0c0c0-0000-4000-8000-0000000001b1', 'c0c0c0c0-0000-4000-8000-0000000001c1')) then
    raise exception 'CD-4 failed: something deleted came back or was kept';
  end if;
  if pg_temp.n() <> 0 then raise exception 'CD-4 failed: count %', pg_temp.n(); end if;
end $$;

-- 7. CD-8: a comment already longer than 150 stays readable, and its author can still delete and undo it.
select set_config('stack.restoring_comment', 'c0c0c0c0-0000-4000-8000-0000000001e1', true);
insert into public.comments (id, stack_id, author_id, body) values
  ('c0c0c0c0-0000-4000-8000-0000000001e1', 'c0c0c0c0-0000-4000-8000-000000000051', 'c0c0c0c0-0000-4000-8000-0000000000b1', repeat('e', 400));
select set_config('stack.restoring_comment', '', true);
set local role authenticated;
select pg_temp.as_user('c0c0c0c0-0000-4000-8000-0000000000b1');
do $$ begin
  if (select char_length(body) from public.comments where id = 'c0c0c0c0-0000-4000-8000-0000000001e1') <> 400 then
    raise exception 'CD-8 failed: an older long comment can''t be read';
  end if;
  if not public.delete_comment('c0c0c0c0-0000-4000-8000-0000000001e1') or not public.restore_comment('c0c0c0c0-0000-4000-8000-0000000001e1') then
    raise exception 'CD-8 failed: an older long comment could not be deleted and put back';
  end if;
end $$;
reset role;

rollback;
\echo 'comment_delete: all checks passed'

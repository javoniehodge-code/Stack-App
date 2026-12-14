-- Regression tests for 20261221000000_inbox_remix_comment_likes.sql (the Dec 14 inbox: comment likes, their
-- notifications, removing notifications, remixes in the badge). Run only on a disposable test database that has it
-- applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/comment_likes.test.sql
--
-- A owns the Stack; B comments on it; C and A like B's comment; D is blocked by B.

begin;

insert into auth.users (id, email) values
  ('c1c1c1c1-0000-4000-8000-0000000000a1', 'clike.a@stack.test'),
  ('c1c1c1c1-0000-4000-8000-0000000000b1', 'clike.b@stack.test'),
  ('c1c1c1c1-0000-4000-8000-0000000000c1', 'clike.c@stack.test'),
  ('c1c1c1c1-0000-4000-8000-0000000000d1', 'clike.d@stack.test');
insert into public.profiles (id, handle, name) values
  ('c1c1c1c1-0000-4000-8000-0000000000a1', 'clikea', 'Like A'),
  ('c1c1c1c1-0000-4000-8000-0000000000b1', 'clikeb', 'Like B'),
  ('c1c1c1c1-0000-4000-8000-0000000000c1', 'clikec', 'Like C'),
  ('c1c1c1c1-0000-4000-8000-0000000000d1', 'cliked', 'Like D')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;
insert into public.stacks (id, author_id, title, sections, status, visibility) values
  ('c1c1c1c1-0000-4000-8000-000000000051', 'c1c1c1c1-0000-4000-8000-0000000000a1', 'Like test',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public');
insert into public.blocks (blocker_id, blocked_id) values ('c1c1c1c1-0000-4000-8000-0000000000b1', 'c1c1c1c1-0000-4000-8000-0000000000d1');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true) $$;
-- B's comment-like notifications (as the database holds them, whoever is asking).
create function pg_temp.notes(actor uuid default null) returns bigint language sql security definer as $$
  select count(*) from public.notifications
   where recipient_id = 'c1c1c1c1-0000-4000-8000-0000000000b1' and type = 'comment_like' and (actor is null or actor_id = actor) $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.notes(uuid) to authenticated, anon;

-- B comments.
set local role authenticated;
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000b1');
insert into public.comments (id, stack_id, body) values ('c1c1c1c1-0000-4000-8000-0000000001b1', 'c1c1c1c1-0000-4000-8000-000000000051', 'Nice desk');

-- 1. C likes B's comment: B is notified once, and unlike + like again doesn't notify twice.
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000c1');
insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
delete from public.comment_likes where comment_id = 'c1c1c1c1-0000-4000-8000-0000000001b1';
insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
do $$ begin
  if pg_temp.notes() <> 1 then raise exception 'CL-1 failed: % comment-like notifications after like, unlike, like', pg_temp.notes(); end if;
end $$;

-- 2. Regression (owner, Dec 14): like → B removes the notification → unlike → like again must not notify again.
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000b1');
delete from public.notifications where type = 'comment_like';
do $$ begin
  if pg_temp.notes() <> 0 then raise exception 'CL-2 setup failed: B could not remove the notification'; end if;
end $$;
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000c1');
delete from public.comment_likes where comment_id = 'c1c1c1c1-0000-4000-8000-0000000001b1';
insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
do $$ begin
  if pg_temp.notes() <> 0 then raise exception 'CL-2 failed: re-liking after the notification was removed notified again'; end if;
end $$;

-- 3. Another person's like still notifies; liking your own comment doesn't.
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000a1');
insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000b1');
insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
do $$ begin
  if pg_temp.notes('c1c1c1c1-0000-4000-8000-0000000000a1') <> 1 then raise exception 'CL-3 failed: A''s like did not notify'; end if;
  if pg_temp.notes('c1c1c1c1-0000-4000-8000-0000000000b1') <> 0 then raise exception 'CL-3 failed: liking your own comment notified'; end if;
end $$;

-- 4. Between blocked people: the comment is hidden from D, so D can't like it, and there's no notification.
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000d1');
do $$ begin
  insert into public.comment_likes (comment_id) values ('c1c1c1c1-0000-4000-8000-0000000001b1');
  raise exception 'CL-4 failed: someone blocked liked the comment';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  if pg_temp.notes('c1c1c1c1-0000-4000-8000-0000000000d1') <> 0 then raise exception 'CL-4 failed: a blocked person''s like notified'; end if;
end $$;

-- 5. Likes are readable with the comment (counts), but each person removes only their own like and notification.
select pg_temp.as_user('c1c1c1c1-0000-4000-8000-0000000000c1');
do $$ begin
  if (select count(*) from public.comment_likes where comment_id = 'c1c1c1c1-0000-4000-8000-0000000001b1') < 3 then
    raise exception 'CL-5 failed: likes on a visible comment are not readable';
  end if;
end $$;
delete from public.comment_likes where user_id = 'c1c1c1c1-0000-4000-8000-0000000000a1';
delete from public.notifications where recipient_id = 'c1c1c1c1-0000-4000-8000-0000000000b1';
do $$ begin
  if pg_temp.notes('c1c1c1c1-0000-4000-8000-0000000000a1') <> 1 then raise exception 'CL-5 failed: C removed B''s notification'; end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.comment_likes where user_id = 'c1c1c1c1-0000-4000-8000-0000000000a1') then
    raise exception 'CL-5 failed: C removed A''s like';
  end if;
end $$;

-- 6. The ledger is private.
set local role authenticated;
do $$ begin
  perform 1 from private.comment_like_notices;
  raise exception 'CL-6 failed: the ledger is readable';
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
\echo 'comment_likes: all checks passed'

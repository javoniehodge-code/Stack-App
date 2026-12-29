-- Regression tests for 20270122000000_notification_badge.sql: the Notifications switches decide the Inbox badge.
-- Run only on a disposable test database that has it applied (never on live). Everything runs in one transaction and
-- is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/notification_badge.test.sql

begin;

insert into auth.users (id, email) values
  ('b4b4b4b4-0000-4000-8000-0000000000a1', 'badge.a@stack.test'),
  ('b4b4b4b4-0000-4000-8000-0000000000b1', 'badge.b@stack.test'),
  ('b4b4b4b4-0000-4000-8000-0000000000c1', 'badge.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('b4b4b4b4-0000-4000-8000-0000000000a1', 'badgea', 'Badge A'),
  ('b4b4b4b4-0000-4000-8000-0000000000b1', 'badgeb', 'Badge B'),
  ('b4b4b4b4-0000-4000-8000-0000000000c1', 'badgec', 'Badge C')
  on conflict (id) do nothing;
insert into public.stacks (id, author_id, title, sections, status, visibility) values
  ('b4b4b4b4-0000-4000-8000-000000000051', 'b4b4b4b4-0000-4000-8000-0000000000a1', 'Mine',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public');

-- One unread notice of every type for A, from B.
insert into public.notifications (recipient_id, actor_id, type, stack_id)
select 'b4b4b4b4-0000-4000-8000-0000000000a1', 'b4b4b4b4-0000-4000-8000-0000000000b1', t,
       case when t = 'follow' then null else 'b4b4b4b4-0000-4000-8000-000000000051'::uuid end
  from unnest(array['comment', 'reply', 'mention', 'stack_mention', 'like', 'comment_like', 'save', 'item_save',
                    'fork', 'follow', 'repost']) t;
-- Already read, and one for B: never in A's badge.
insert into public.notifications (recipient_id, actor_id, type, read_at) values
  ('b4b4b4b4-0000-4000-8000-0000000000a1', 'b4b4b4b4-0000-4000-8000-0000000000c1', 'follow', now()),
  ('b4b4b4b4-0000-4000-8000-0000000000b1', 'b4b4b4b4-0000-4000-8000-0000000000a1', 'follow', null);

create function pg_temp.as_a() returns void language sql as $$
  select set_config('request.jwt.claims', '{"sub":"b4b4b4b4-0000-4000-8000-0000000000a1","role":"authenticated"}', true) $$;
grant execute on function pg_temp.as_a() to authenticated;
create function pg_temp.expect(got int, want int, what text) returns void language plpgsql as $$
begin
  if got <> want then raise exception '%: badge % (want %)', what, got, want; end if;
end $$;
grant execute on function pg_temp.expect(int, int, text) to authenticated;

set local role authenticated;
select pg_temp.as_a();

-- 1. No settings row: every type counts.
select pg_temp.expect(public.inbox_badge_count(), 11, '1. no row');

-- 2. A row made with only one choice starts every other type on (saves and reposts too).
insert into public.notification_settings (user_id, follows) values ('b4b4b4b4-0000-4000-8000-0000000000a1', false);
select pg_temp.expect(public.inbox_badge_count(), 10, '2. follows off');

-- 3. Each switch covers its grouped types (Javonie, Dec 29).
update public.notification_settings set comments = false where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 6, '3a. comments off: comment, reply, mention, stack_mention');
update public.notification_settings set likes = false where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 4, '3b. likes off: like, comment_like');
update public.notification_settings set saves = false where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 2, '3c. saves off: save, item_save');
update public.notification_settings set remixes = false where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 1, '3d. remixes off: fork');
update public.notification_settings set reposts = false where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 0, '3e. reposts off');

-- 4. Switched-off notices are still there and still unread in the Inbox list.
do $$ begin
  if (select count(*) from public.notifications where recipient_id = auth.uid() and read_at is null) <> 11 then
    raise exception '4. switched-off notices should stay unread in the list';
  end if;
end $$;

-- 5. Turning one back on counts its notices again.
update public.notification_settings set follows = true where user_id = auth.uid();
select pg_temp.expect(public.inbox_badge_count(), 1, '5. follows back on');

-- 6. Push is gone; News stays (hidden in Settings, kept in the database).
reset role;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notification_settings' and column_name = 'push') then
    raise exception '6. push column should be gone';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notification_settings' and column_name = 'news') then
    raise exception '6. news column should stay';
  end if;
end $$;

\echo 'notification_badge: all passed'
rollback;

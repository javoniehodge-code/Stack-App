-- Rollback for 20261221000000_inbox_remix_comment_likes.sql: the badge leaves remixes out again; comment likes, their
-- notifications and removing notifications go.
-- Re-runnable.

begin;

create or replace function public.inbox_badge_count()
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int
    from public.notifications n
   where n.recipient_id = auth.uid()
     and n.read_at is null
     and n.type <> 'fork'
     and n.created_at > coalesce((select s.seen_at from public.inbox_seen s where s.user_id = auth.uid()), '-infinity'::timestamptz);
$$;

drop policy if exists "remove own notifications" on public.notifications;
revoke delete on public.notifications from authenticated;

drop table if exists public.comment_likes;
drop function if exists public.notify_on_comment_like();
drop table if exists private.comment_like_notices;
delete from public.notifications where type = 'comment_like';
drop index if exists public.notifications_comment_like_uniq;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost', 'stack_mention'));

commit;

notify pgrst, 'reload schema';

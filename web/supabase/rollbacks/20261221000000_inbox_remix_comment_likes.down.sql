-- Rollback for 20261221000000_inbox_remix_comment_likes.sql: the badge leaves remixes out again and comment likes go.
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

drop table if exists public.comment_likes;

commit;

notify pgrst, 'reload schema';

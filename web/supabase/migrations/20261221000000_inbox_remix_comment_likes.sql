-- The Dec 14 inbox: remix notifications counted again, and liking a comment from the inbox.
--
-- * inbox_badge_count(): remixes ("fork") now count toward the Inbox badge, since remixing is live and the inbox
--   shows them. Otherwise unchanged (20261205000000_inbox_seen.sql).
-- * comment_likes: one row per person per comment they like, from the inbox's ♡ or the ♡ under a comment on the
--   Stack. Anyone who can see a comment can see its likes (for the count); a like needs a comment you can see.
--   A deleted comment takes its likes with it (and Undo puts the comment back without them).
-- * "comment_like" notifications: the comment's author hears about each person's like once, ever. Who has been told
--   is kept in private.comment_like_notices, apart from the notifications the recipient can remove (as
--   private.stack_mention_notices does for Stack mentions), so like, remove the notification, unlike and like again
--   doesn't notify a second time. Not for liking your own comment, nor between blocked people.
-- * Removing a notification: each person may delete their own (the inbox's swipe to remove).
-- Additive and re-runnable. Rollback: rollbacks/20261221000000_inbox_remix_comment_likes.down.sql.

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
     and n.created_at > coalesce((select s.seen_at from public.inbox_seen s where s.user_id = auth.uid()), '-infinity'::timestamptz);
$$;

create table if not exists public.comment_likes (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  comment_id uuid not null references public.comments (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);
create index if not exists comment_likes_comment_idx on public.comment_likes (comment_id);

alter table public.comment_likes enable row level security;
revoke all on public.comment_likes from public, anon, authenticated;
grant select on public.comment_likes to anon;
grant select, insert, delete on public.comment_likes to authenticated;

drop policy if exists "read own comment likes" on public.comment_likes;
drop policy if exists "likes on visible comments" on public.comment_likes;
create policy "likes on visible comments" on public.comment_likes for select using (
  exists (select 1 from public.comments c where c.id = comment_id));
drop policy if exists "like visible comments" on public.comment_likes;
create policy "like visible comments" on public.comment_likes for insert to authenticated with check (
  user_id = auth.uid() and exists (select 1 from public.comments c where c.id = comment_id));
drop policy if exists "unlike comments" on public.comment_likes;
create policy "unlike comments" on public.comment_likes for delete to authenticated using (user_id = auth.uid());

-- Notifications for comment likes.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost', 'stack_mention', 'comment_like'));
create unique index if not exists notifications_comment_like_uniq on public.notifications (recipient_id, actor_id, comment_id)
  where type = 'comment_like';

-- Who has been told about whose like of which comment (kept when the notification is read or removed).
create table if not exists private.comment_like_notices (
  comment_id uuid not null references public.comments (id) on delete cascade,
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  at         timestamptz not null default now(),
  primary key (comment_id, actor_id)
);
alter table private.comment_like_notices enable row level security;
revoke all on private.comment_like_notices from public, anon, authenticated;

create or replace function public.notify_on_comment_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  n int;
begin
  select cm.id, cm.author_id, s.id as stack_id, s.title
    into c
    from comments cm
    join stacks s on s.id = cm.stack_id and s.status = 'published'
   where cm.id = new.comment_id;
  if c.id is null or c.author_id is null or c.author_id = new.user_id or blocked_between(c.author_id, new.user_id) then
    return null;
  end if;
  insert into private.comment_like_notices (comment_id, actor_id) values (c.id, new.user_id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    return null;
  end if;
  insert into notifications (recipient_id, actor_id, type, stack_id, comment_id, metadata)
  values (c.author_id, new.user_id, 'comment_like', c.stack_id, c.id, jsonb_build_object('stack_title', c.title))
  on conflict do nothing;
  return null;
end;
$$;
revoke execute on function public.notify_on_comment_like() from public, anon, authenticated;

drop trigger if exists comment_likes_notify on public.comment_likes;
create trigger comment_likes_notify after insert on public.comment_likes
  for each row execute function public.notify_on_comment_like();

-- Removing your own notifications.
grant delete on public.notifications to authenticated;
drop policy if exists "remove own notifications" on public.notifications;
create policy "remove own notifications" on public.notifications for delete to authenticated using (recipient_id = auth.uid());

commit;

notify pgrst, 'reload schema';

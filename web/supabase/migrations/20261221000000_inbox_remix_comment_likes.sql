-- The Dec 14 inbox: remix notifications counted again, and liking a comment from the inbox.
--
-- * inbox_badge_count(): remixes ("fork") now count toward the Inbox badge, since remixing is live and the inbox
--   shows them. Otherwise unchanged (20261205000000_inbox_seen.sql).
-- * comment_likes: one row per person per comment they like, from the inbox's ♡ or the ♡ under a comment on the
--   Stack. Anyone who can see a comment can see its likes (for the count); a like needs a comment you can see.
--   Nobody is notified yet. A deleted comment takes its likes with it (and Undo puts the comment back without them).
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

commit;

notify pgrst, 'reload schema';

-- The Inbox badge clears when you open Inbox (agreed Nov 29, like Instagram). New notifications keep their dot and
-- stay under "New" until you tap them or Mark all read; only the badge in the bottom bar changes.
--
-- * inbox_seen: when each person last opened Inbox. Private to them (it isn't on profiles, which anyone can read).
-- * mark_inbox_seen(): records that the signed-in person opened Inbox now.
-- * inbox_badge_count(): their unread notifications that arrived after they last opened Inbox (all unread ones if
--   they never have). Remixes ("fork") aren't counted, as before.
-- Nothing is changed in existing data.

begin;

create table if not exists public.inbox_seen (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);

alter table public.inbox_seen enable row level security;
revoke all on public.inbox_seen from public, anon, authenticated;
grant select, insert, update on public.inbox_seen to authenticated;

drop policy if exists "read own inbox seen" on public.inbox_seen;
create policy "read own inbox seen" on public.inbox_seen for select to authenticated using (user_id = auth.uid());
drop policy if exists "record own inbox seen" on public.inbox_seen;
create policy "record own inbox seen" on public.inbox_seen for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "update own inbox seen" on public.inbox_seen;
create policy "update own inbox seen" on public.inbox_seen for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.mark_inbox_seen()
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.inbox_seen (user_id, seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set seen_at = excluded.seen_at;
$$;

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

revoke execute on function public.mark_inbox_seen() from public, anon;
revoke execute on function public.inbox_badge_count() from public, anon;
grant execute on function public.mark_inbox_seen() to authenticated;
grant execute on function public.inbox_badge_count() to authenticated;

commit;

notify pgrst, 'reload schema';

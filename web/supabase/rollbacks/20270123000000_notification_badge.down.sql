-- Undoes 20270123000000_notification_badge: the badge counts every unread notice again and the push column comes back
-- (everyone off, as before). Saves and Reposts default off again.
alter table public.notification_settings add column if not exists push boolean not null default false;
alter table public.notification_settings alter column saves set default false;
alter table public.notification_settings alter column reposts set default false;

revoke all on table public.notification_settings from public, anon, authenticated;
grant select, insert (user_id, push, news, comments, follows, remixes, likes, saves, reposts),
      update (user_id, push, news, comments, follows, remixes, likes, saves, reposts)
  on table public.notification_settings to authenticated;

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

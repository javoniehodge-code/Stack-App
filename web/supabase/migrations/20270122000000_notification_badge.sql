-- Notification settings decide the Inbox badge (Javonie, Dec 29). Tundra is a web app, so there's no push: the push
-- choice goes. Each type switch now decides whether new notices of that type add to the badge on the Inbox icon; they
-- always show in the Inbox list, and stay unread there until tapped or Mark all read.
--
-- * Comments also covers replies and mentions (in comments and in Stacks), Likes also covers comment likes, Saves also
--   covers items saved from your Stacks. Remixes is "fork". New followers is "follow". Reposts is "repost".
-- * Every type starts on, so the badge counts what it counted before for anyone who never changes a switch. Saves and
--   Reposts were off by default only because they were meant for push. Prod had no saved rows when this was written.
-- * News from Tundra is hidden in Settings until there's news to send (Javonie, Dec 29); its column and saved
--   choices stay.
--
-- Rollback: supabase/rollbacks/20270122000000_notification_badge.down.sql

alter table public.notification_settings alter column saves set default true;
alter table public.notification_settings alter column reposts set default true;
alter table public.notification_settings drop column if exists push;

revoke all on table public.notification_settings from public, anon, authenticated;
grant select, insert (user_id, news, comments, follows, remixes, likes, saves, reposts),
      update (user_id, news, comments, follows, remixes, likes, saves, reposts)
  on table public.notification_settings to authenticated;

-- Unread notices that arrived since Inbox was last opened, leaving out the types you switched off. No settings row
-- means every type is on.
create or replace function public.inbox_badge_count()
returns int
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::int
    from public.notifications n
    left join public.notification_settings ns on ns.user_id = n.recipient_id
   where n.recipient_id = auth.uid()
     and n.read_at is null
     and n.created_at > coalesce((select s.seen_at from public.inbox_seen s where s.user_id = auth.uid()), '-infinity'::timestamptz)
     and case
           when n.type in ('comment', 'reply', 'mention', 'stack_mention') then coalesce(ns.comments, true)
           when n.type = 'follow' then coalesce(ns.follows, true)
           when n.type = 'fork' then coalesce(ns.remixes, true)
           when n.type in ('like', 'comment_like') then coalesce(ns.likes, true)
           when n.type in ('save', 'item_save') then coalesce(ns.saves, true)
           when n.type = 'repost' then coalesce(ns.reposts, true)
           else true
         end;
$$;

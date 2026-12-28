-- Notification settings (settings pack, Dec 28): what also reaches your phone or email. Everything always shows in the
-- Inbox; these choices only decide push and email. Nothing sends push or activity email yet, so the Settings row keeps
-- its "not built yet" clock (Javonie, Dec 28) and these rows wait for the senders.
--
-- * One row per person, made on their first change. No row means the defaults below.
-- * Defaults (pack): push off, activity emails weekly, News from Tundra off; Comments, New followers, Remixes and
--   Likes on; Saves and Reposts off. Sign-in codes and account and safety emails always send (no setting).
-- * Only you can read or change your row (the update grant names user_id only because an upsert sets it again; the
--   policy keeps it yours). It goes with your profile when the account is erased.
--
-- Rollback: supabase/rollbacks/20270118000000_notification_settings.down.sql

create table if not exists public.notification_settings (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  push           boolean not null default false,
  activity_email text    not null default 'weekly' check (activity_email in ('off', 'daily', 'weekly')),
  news           boolean not null default false,
  comments       boolean not null default true,
  follows        boolean not null default true,
  remixes        boolean not null default true,
  likes          boolean not null default true,
  saves          boolean not null default false,
  reposts        boolean not null default false,
  updated_at     timestamptz not null default now()
);

alter table public.notification_settings enable row level security;

revoke all on table public.notification_settings from public, anon, authenticated;
grant select, insert (user_id, push, activity_email, news, comments, follows, remixes, likes, saves, reposts),
      update (user_id, push, activity_email, news, comments, follows, remixes, likes, saves, reposts)
  on table public.notification_settings to authenticated;

drop policy if exists "read your notification settings" on public.notification_settings;
create policy "read your notification settings" on public.notification_settings
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "make your notification settings" on public.notification_settings;
create policy "make your notification settings" on public.notification_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "change your notification settings" on public.notification_settings;
create policy "change your notification settings" on public.notification_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function private.touch_notification_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists notification_settings_touch on public.notification_settings;
create trigger notification_settings_touch before update on public.notification_settings
  for each row execute function private.touch_notification_settings();

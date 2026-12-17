-- Rollback of migrations/20270103000000_editor_tips.sql. The app tolerates the column being gone (it falls back to the
-- setting kept on the device), so it can be rolled back in either order.

begin;

revoke update (editor_tips) on public.profiles from authenticated;
alter table public.profiles drop column if exists editor_tips;

commit;

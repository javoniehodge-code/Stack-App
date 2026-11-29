-- Rollback for 20261205000000_inbox_seen.sql. Run by hand, then mark the migration reverted:
--   supabase migration repair --status reverted 20261205000000
-- Removes inbox_badge_count, mark_inbox_seen and inbox_seen (with the times people last opened Inbox). The app's
-- badge then counts every unread notification again, as before (it falls back when the count function is missing).

begin;

drop function if exists public.inbox_badge_count();
drop function if exists public.mark_inbox_seen();
drop table if exists public.inbox_seen;

commit;

notify pgrst, 'reload schema';

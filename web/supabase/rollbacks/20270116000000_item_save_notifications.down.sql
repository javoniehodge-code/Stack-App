-- Rollback for 20270116000000_item_save_notifications: no item save notifications.
drop trigger if exists bucket_items_item_save on public.bucket_items;
drop function if exists private.bucket_items_item_save();
drop function if exists private.sync_item_save_notice(uuid, uuid, boolean);
delete from public.notifications where type = 'item_save';
drop index if exists public.notifications_item_save_uniq;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost', 'stack_mention',
                  'comment_like'));

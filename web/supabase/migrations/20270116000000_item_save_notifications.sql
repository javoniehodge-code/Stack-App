-- Item save notifications (Javonie, Dec 27): when someone saves items from your Stack to one of their lists, you hear
-- "Maya saved 3 items from Rainy Days". One notification per person and Stack: saving more items later updates its
-- count and brings it back to the top as unread, so a few saves don't fill the Inbox. Lists are private, so the
-- notification never names or links the list; it opens the Stack.
--
-- * type "item_save", metadata {stack_title, count}. count is how many items from that Stack the person has in their
--   lists now (a move between their lists changes nothing).
-- * Raised by triggers on public.bucket_items, so every way items are added (add_bucket_picks today) is covered.
--   An Undo, or the person removing those items later, lowers the count; at 0 the notification goes away.
-- * Changes for one person and Stack are serialized (advisory lock) before counting, so saves or removals made at
--   the same moment in two tabs still leave the right count. Test: supabase/tests/item_save_race.sh.
-- * Same rules as whole-Stack saves (notify_stack_author): published Stacks only, never for your own Stack, and the
--   notifications_skip_blocked trigger still drops it between blocked people.
--
-- Rollback: supabase/rollbacks/20270116000000_item_save_notifications.down.sql

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comment', 'reply', 'mention', 'like', 'save', 'fork', 'follow', 'repost', 'stack_mention',
                  'comment_like', 'item_save'));

create unique index if not exists notifications_item_save_uniq on public.notifications (recipient_id, actor_id, stack_id)
  where type = 'item_save';

-- How many of one Stack's items a person has in their lists, and the notification to match.
create or replace function private.sync_item_save_notice(p_actor uuid, p_stack uuid, p_added boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  st  record;
  cnt int;
begin
  select id, author_id, title into st from public.stacks where id = p_stack;
  if st.id is null or p_actor is null or st.author_id = p_actor then
    return;
  end if;
  -- One change at a time per person and Stack (Javonie's review, Dec 27): without this, two tabs saving or removing
  -- at once each count before the other commits, and the notice keeps a stale count. Held until commit, so the
  -- second one counts after the first is in. Every list RPC takes the person's profile lock first (bucket_owner),
  -- so this lock is always taken in the same order and can't deadlock with them.
  perform pg_advisory_xact_lock(hashtextextended('item_save:' || p_actor::text || ':' || p_stack::text, 0));
  select count(*)::int into cnt from public.bucket_items
   where owner_id = p_actor and stack_id = p_stack and pick_id is not null;
  if cnt = 0 then
    delete from public.notifications
     where recipient_id = st.author_id and actor_id = p_actor and stack_id = p_stack and type = 'item_save';
    return;
  end if;
  if not p_added then
    -- Fewer items now: the count follows, the notification keeps its place and read state.
    update public.notifications
       set metadata = metadata || jsonb_build_object('count', cnt)
     where recipient_id = st.author_id and actor_id = p_actor and stack_id = p_stack and type = 'item_save'
       and (metadata->>'count')::int is distinct from cnt;
    return;
  end if;
  -- Only a published Stack raises one (as notify_stack_author).
  if not exists (select 1 from public.stacks where id = p_stack and status = 'published') then
    return;
  end if;
  insert into public.notifications (recipient_id, actor_id, type, stack_id, metadata)
  values (st.author_id, p_actor, 'item_save', p_stack, jsonb_build_object('stack_title', st.title, 'count', cnt))
  on conflict (recipient_id, actor_id, stack_id) where type = 'item_save' do update
     set metadata = excluded.metadata,
         created_at = now(),
         read_at = null
   where (public.notifications.metadata->>'count')::int is distinct from (excluded.metadata->>'count')::int
     and (excluded.metadata->>'count')::int > coalesce((public.notifications.metadata->>'count')::int, 0);
end $$;

revoke all on function private.sync_item_save_notice(uuid, uuid, boolean) from public, anon, authenticated;

-- Per row: add_bucket_picks inserts up to 100 items one at a time; each call is a small count on bucket_items_stack.
create or replace function private.bucket_items_item_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.stack_id is not null and new.pick_id is not null then
      perform private.sync_item_save_notice(new.owner_id, new.stack_id, true);
    end if;
  elsif old.stack_id is not null and old.pick_id is not null then
    perform private.sync_item_save_notice(old.owner_id, old.stack_id, false);
  end if;
  return null;
end $$;

revoke all on function private.bucket_items_item_save() from public, anon, authenticated;

drop trigger if exists bucket_items_item_save on public.bucket_items;
create trigger bucket_items_item_save
  after insert or delete on public.bucket_items
  for each row execute function private.bucket_items_item_save();

-- Deleting and removing comments, with Undo, and new comments up to 150 characters (Task 12c-1, owner Dec 8).
--
-- * Who: a comment's author deletes it; a Stack's author removes any comment on their Stack. Only through
--   delete_comment(); the direct delete policy goes, so every delete can be undone the same way.
-- * Undo: the deleted comment waits in private.comment_trash (nobody reads it directly) and restore_comment() puts it
--   back as it was (same id, time, thread and notifications, nobody notified again), for whoever deleted it, within 30
--   seconds (the app offers 5). After that it's gone: the app forgets it at 5 seconds, and anything older than a minute
--   is cleared on every delete or Undo.
-- * Replies: they keep pointing at a deleted comment (no foreign key now), and the app shows "Comment deleted" above
--   them; the comment itself, its text and its author, is gone from the table.
-- * 150 characters for new comments and replies (owner, Dec 8; was 500). Comments already longer stay.

-- 1. Replies keep their deleted comment's id.
alter table public.comments drop constraint if exists comments_parent_id_fkey;

-- 2. Deleted comments, waiting for Undo.
create table private.comment_trash (
  comment_id       uuid primary key,
  stack_id         uuid not null,
  author_id        uuid not null,
  parent_id        uuid,
  body             text not null,
  created_at       timestamptz not null,
  notification_ids uuid[] not null default '{}',
  deleted_by       uuid not null,
  deleted_at       timestamptz not null default now()
);
revoke all on private.comment_trash from public, anon, authenticated;

create or replace function private.purge_comment_trash()
returns void
language sql
security definer
set search_path = public
as $$
  delete from private.comment_trash where deleted_at < now() - interval '1 minute';
$$;

-- 3. New comments: up to 150 characters; replies stay one level deep and on the same Stack, and a reply into a
-- thread started by someone blocked with the replier becomes a plain comment (as before). A comment being put back by
-- Undo keeps everything it had. Replaces the version from blocks.
create or replace function public.comments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  par record;
begin
  if current_setting('stack.restoring_comment', true) = new.id::text then
    return new;
  end if;
  if char_length(btrim(new.body)) > 150 then
    raise exception 'comments are limited to 150 characters' using errcode = '22023';
  end if;
  if new.parent_id is null then
    return new;
  end if;
  select id, stack_id, parent_id into par from comments where id = new.parent_id;
  if par.id is null or par.stack_id <> new.stack_id then
    new.parent_id := null;
    return new;
  elsif par.parent_id is not null then
    new.parent_id := par.parent_id;
  end if;
  if blocked_between(new.author_id, (select author_id from comments where id = new.parent_id)) then
    new.parent_id := null;
  end if;
  return new;
end;
$$;

-- 4. Nobody is notified again when a comment is put back.
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row when (current_setting('stack.restoring_comment', true) is distinct from new.id::text)
  execute function public.notify_on_comment();

-- 5. Deleting goes through delete_comment() only.
drop policy if exists "delete own comments" on public.comments;

-- Deletes comment `p_id`: its author, or the author of its Stack. The comment goes at once (the count drops through
-- the existing counter); it waits in the trash for Undo. False if it's already gone.
create or replace function public.delete_comment(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  c  public.comments;
  stack_author uuid;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  perform private.purge_comment_trash();
  select * into c from comments where id = p_id for update;
  if c.id is null then
    return false;
  end if;
  select author_id into stack_author from stacks where id = c.stack_id;
  if c.author_id <> me and stack_author is distinct from me then
    raise exception 'only its author or the Stack''s author can delete a comment' using errcode = '42501';
  end if;
  insert into private.comment_trash (comment_id, stack_id, author_id, parent_id, body, created_at, notification_ids, deleted_by)
  values (c.id, c.stack_id, c.author_id, c.parent_id, c.body, c.created_at,
          coalesce((select array_agg(n.id) from notifications n where n.comment_id = c.id), '{}'), me)
  on conflict (comment_id) do nothing;
  delete from comments where id = c.id;
  return true;
end;
$$;

-- Undo: puts comment `p_id` back as it was, for whoever deleted it, within 30 seconds. False when it can't (too late,
-- someone else's, or its Stack is gone).
create or replace function public.restore_comment(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  t  private.comment_trash;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into t from private.comment_trash
   where comment_id = p_id and deleted_by = me and deleted_at > now() - interval '30 seconds'
   for update;
  perform private.purge_comment_trash();
  if t.comment_id is null then
    return false;
  end if;
  delete from private.comment_trash where comment_id = p_id;
  if not exists (select 1 from stacks where id = t.stack_id) or not exists (select 1 from profiles where id = t.author_id) then
    return false;
  end if;
  perform set_config('stack.restoring_comment', p_id::text, true);
  insert into comments (id, stack_id, author_id, parent_id, body, created_at)
  values (t.comment_id, t.stack_id, t.author_id, t.parent_id, t.body, t.created_at);
  perform set_config('stack.restoring_comment', '', true);
  update notifications set comment_id = p_id where id = any (t.notification_ids);
  return true;
end;
$$;

-- After the app's 5 seconds: comment `p_id` can't be put back any more (its text is cleared now, not at the next
-- clean-up). Only by whoever deleted it.
create or replace function public.forget_deleted_comment(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from private.comment_trash where comment_id = p_id and deleted_by = auth.uid();
$$;

revoke execute on function private.purge_comment_trash() from public, anon, authenticated;
revoke execute on function public.delete_comment(uuid), public.restore_comment(uuid), public.forget_deleted_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid), public.restore_comment(uuid), public.forget_deleted_comment(uuid) to authenticated;

-- Rollback for 20261214000000_comment_delete.sql: comments are deleted directly again (own only, no Undo), new ones
-- up to 500 characters, and replies to a deleted comment become top-level (their parent link is cleared before the
-- foreign key returns). Comments still waiting for Undo are gone for good. Re-runnable.

begin;

drop function if exists public.forget_deleted_comment(uuid);
drop function if exists public.restore_comment(uuid);
drop function if exists public.delete_comment(uuid);
drop function if exists private.purge_comment_trash();
drop table if exists private.comment_trash;

drop policy if exists "delete own comments" on public.comments;
create policy "delete own comments" on public.comments for delete using (author_id = auth.uid());

drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_on_comment();

-- The version from blocks (no length rule beyond the column's 500, no Undo).
create or replace function public.comments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  par record;
begin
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

update public.comments c set parent_id = null
 where parent_id is not null and not exists (select 1 from public.comments p where p.id = c.parent_id);
alter table public.comments drop constraint if exists comments_parent_id_fkey;
alter table public.comments
  add constraint comments_parent_id_fkey foreign key (parent_id) references public.comments (id) on delete set null;

commit;

-- Profile v2, P1b: "Allow others to remix your stacks".
--
-- profiles.allow_remix, on by default (every existing account stays as it is), and the owner may change it. When it's
-- off, a Stack that remixes one of theirs publishes without the remix link: no forked_from_id, so no remix count and no
-- remix notification (the same as an original the remixer can't open). One trigger covers publish_draft, the older
-- save_stack and any later path. Additive and re-runnable.
-- Rollback: rollbacks/20261208000000_allow_remix.down.sql. Release: database first (the app reads the column).

begin;

alter table public.profiles add column if not exists allow_remix boolean not null default true;
grant update (allow_remix) on public.profiles to authenticated;

create or replace function public.stacks_respect_allow_remix()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.forked_from_id is not null and exists (
    select 1
      from stacks o
      join profiles p on p.id = o.author_id
     where o.id = new.forked_from_id
       and o.author_id <> new.author_id
       and not p.allow_remix
  ) then
    new.forked_from_id := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.stacks_respect_allow_remix() from public, anon, authenticated;

drop trigger if exists stacks_respect_allow_remix on public.stacks;
create trigger stacks_respect_allow_remix
  before insert or update of forked_from_id on public.stacks
  for each row execute function public.stacks_respect_allow_remix();

commit;

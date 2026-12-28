-- Delete account (settings pack, Dec 28).
--
-- * request_account_deletion(handle): you type your @handle; the account is marked (profiles.deleting_at) and from then
--   on treated like a hidden account: is_blocked_with() is true for it, so its profile, Stacks, comments, lists and
--   mentions are left out for everyone else at once, wherever blocking already applies. The app then signs you out.
-- * Signing in within 30 days, the app asks "Keep your account?" (my_account_deletion). Keep my account calls
--   cancel_account_deletion(); Continue deleting signs out again and changes nothing.
-- * After 30 days the erase-accounts Edge Function (run daily, 20270117000001) removes the profile photo from Storage
--   and deletes the auth user. Everything of theirs goes with it through the existing ON DELETE CASCADEs: profile,
--   username (and past usernames), Stacks, drafts, lists, comments, likes, saves, reposts, follows, blocks.
--   What stays: items other people saved keep their copied text in those people's lists (bucket_items.stack_id is
--   set null), and remixes stay with whoever made them (stacks.forked_from_id is set null).
-- * deleting_at changes only through these functions (a trigger keeps it on every other write, as hidden_at is kept).

alter table public.profiles add column if not exists deleting_at timestamptz;

create or replace function private.keep_deleting_at()
returns trigger
language plpgsql
security definer
set search_path = private, public
as $$
begin
  if coalesce(current_setting('stack.account_deletion', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.deleting_at := null;
  else
    new.deleting_at := old.deleting_at;
  end if;
  return new;
end;
$$;
revoke all on function private.keep_deleting_at() from public, anon, authenticated;
drop trigger if exists profiles_keep_deleting_at on public.profiles;
create trigger profiles_keep_deleting_at before insert or update on public.profiles
  for each row execute function private.keep_deleting_at();

-- A hidden account, or one being deleted, is treated like an account everyone has blocked.
create or replace function public.is_blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select other is not null and other is distinct from auth.uid() and (
    exists (select 1 from profiles p where p.id = other and (p.hidden_at is not null or p.deleting_at is not null))
    or (auth.uid() is not null and exists (
      select 1 from blocks b
       where (b.blocker_id = auth.uid() and b.blocked_id = other)
          or (b.blocker_id = other and b.blocked_id = auth.uid())
    ))
  );
$$;

-- Starts deleting your account. p_handle must be your current username (with or without @, any case).
create or replace function public.request_account_deletion(p_handle text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine text;
  stamp timestamptz;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select handle into mine from profiles where id = me;
  if mine is null or lower(btrim(coalesce(p_handle, ''), '@ ')) <> lower(mine) then
    raise exception 'type your username to confirm' using errcode = '22023';
  end if;
  perform set_config('stack.account_deletion', 'on', true);
  update profiles set deleting_at = coalesce(deleting_at, now()) where id = me returning deleting_at into stamp;
  return stamp;
end;
$$;
revoke all on function public.request_account_deletion(text) from public, anon;
grant execute on function public.request_account_deletion(text) to authenticated;

-- Keep my account: stops the deletion.
create or replace function public.cancel_account_deletion()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  perform set_config('stack.account_deletion', 'on', true);
  update profiles set deleting_at = null where id = auth.uid();
end;
$$;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.cancel_account_deletion() to authenticated;

-- When your account's deletion started, or null.
create or replace function public.my_account_deletion()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select deleting_at from profiles where id = auth.uid();
$$;
revoke all on function public.my_account_deletion() from public, anon;
grant execute on function public.my_account_deletion() to authenticated;

-- For the erase-accounts Edge Function (service role only): accounts whose 30 days are up, with their photo path.
create or replace function public.accounts_due_for_erase()
returns table (id uuid, photo text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.photo from profiles p where p.deleting_at is not null and p.deleting_at < now() - interval '30 days';
$$;
revoke all on function public.accounts_due_for_erase() from public, anon, authenticated;
grant execute on function public.accounts_due_for_erase() to service_role;

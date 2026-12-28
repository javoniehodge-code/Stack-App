-- Rollback for 20270117000000_account_deletion: no Delete account.
drop function if exists public.release_account_erase(uuid);
drop function if exists public.claim_account_for_erase(uuid);
drop function if exists public.accounts_due_for_erase();
drop function if exists public.my_account_deletion();
drop function if exists public.cancel_account_deletion();
drop function if exists public.request_account_deletion(text);
create or replace function public.is_blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select other is not null and other is distinct from auth.uid() and (
    exists (select 1 from profiles p where p.id = other and p.hidden_at is not null)
    or (auth.uid() is not null and exists (
      select 1 from blocks b
       where (b.blocker_id = auth.uid() and b.blocked_id = other)
          or (b.blocker_id = other and b.blocked_id = auth.uid())
    ))
  );
$$;
drop trigger if exists profiles_keep_deleting_at on public.profiles;
drop function if exists private.keep_deleting_at();
alter table public.profiles drop column if exists erasing_at;
alter table public.profiles drop column if exists deleting_at;

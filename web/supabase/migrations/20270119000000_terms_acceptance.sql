-- Terms of Service agreement at sign-up (Dec 28).
--
-- * Creating an account means agreeing to the Terms: the sign-up sheet has an unchecked "I agree to Tundra's Terms of
--   Service" box, and create_profile() now takes the version agreed to. It refuses a missing or out-of-date version
--   (hint 'terms') and records the version and the time in private.terms_acceptances, in the same transaction as the
--   profile, so no profile is made without its record.
-- * create_profile() is the only way a profile is made (profiles has no insert policy), and every Stack needs a
--   profile (stacks.author_id), so a new account can't publish anything before agreeing. Accounts made with Google
--   reach the same step. Signing in again never asks: the question belongs to making the profile.
-- * Accounts that existed before this migration aren't asked (Javonie, Dec 28: "no need"), and none is recorded as
--   having agreed.
-- * The record is private: private isn't reachable through the API, and only these functions write it. It goes with
--   the account when the account is erased (on delete cascade from auth.users).
-- * The app's version is TERMS_VERSION in src/lib/legal.ts. When the Terms change, change both together.
--
-- Release order: the app tries the 3-argument create_profile() first and falls back to the old one only while it
-- doesn't exist, so merge the app, then apply this migration (it drops the old 2-argument function).

create table if not exists private.terms_acceptances (
  user_id     uuid not null references auth.users (id) on delete cascade,
  version     text not null check (char_length(version) between 1 and 40),
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);
revoke all on private.terms_acceptances from public, anon, authenticated;

-- The Terms version a new account agrees to.
create or replace function private.terms_current()
returns text
language sql
immutable
set search_path = ''
as $$ select '2026-12-beta-1'::text $$;
revoke all on function private.terms_current() from public, anon, authenticated;

drop function if exists public.create_profile(text, text);

-- Creates the signed-in user's profile with the name and username they chose, once they've agreed to the current
-- Terms. Safe to retry: if this account already has a profile, it is returned unchanged.
create or replace function public.create_profile(p_name text, p_handle text, p_terms_version text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  nm     text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  h      text := lower(btrim(regexp_replace(coalesce(p_handle, ''), '^@', '')));
  result public.profiles;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into result from public.profiles where id = uid;
  if found then
    return result;
  end if;
  if p_terms_version is distinct from private.terms_current() then
    raise exception 'agree to the current Terms of Service first' using errcode = '22023', hint = 'terms';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 50 then
    raise exception 'name must be 1 to 50 characters' using errcode = '22023', hint = 'name';
  end if;
  if h !~ '^[a-z0-9._]{3,30}$' or h ~ '^[._]' or h ~ '[._]$' then
    raise exception 'invalid username' using errcode = '22023', hint = 'handle_invalid';
  end if;
  if public.handle_is_reserved(h) then
    raise exception 'reserved username' using errcode = '22023', hint = 'handle_reserved';
  end if;
  begin
    insert into public.profiles (id, handle, name) values (uid, h, nm) returning * into result;
  exception when unique_violation then
    -- Two requests for the same account at once: return the profile the other one made (it recorded the agreement).
    select * into result from public.profiles where id = uid;
    if found then
      return result;
    end if;
    raise exception 'username taken' using errcode = '23505', hint = 'handle_taken';
  end;
  insert into private.terms_acceptances (user_id, version) values (uid, p_terms_version)
    on conflict (user_id, version) do nothing;
  return result;
end;
$$;

revoke execute on function public.create_profile(text, text, text) from public, anon;
grant execute on function public.create_profile(text, text, text) to authenticated;

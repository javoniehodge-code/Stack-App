-- Undoes 20270119000000_terms_acceptance: back to the 2-argument create_profile (from 20261125000000) and no record.
drop function if exists public.create_profile(text, text, text);
-- Creates the signed-in user's profile with the name and username they chose. Safe to retry: if this account
-- already has a profile, it is returned unchanged.
create or replace function public.create_profile(p_name text, p_handle text)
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
    -- Two requests for the same account at once: return the profile the other one made.
    select * into result from public.profiles where id = uid;
    if found then
      return result;
    end if;
    raise exception 'username taken' using errcode = '23505', hint = 'handle_taken';
  end;
  return result;
end;
$$;

revoke execute on function public.create_profile(text, text) from public, anon;
grant execute on function public.create_profile(text, text) to authenticated;
drop function if exists private.terms_current();
drop table if exists private.terms_acceptances;
